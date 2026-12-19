import {test,expect,type Page} from '@playwright/test';

const origin='https://cms-regression-test.supabase.co';
const storageKey='sb-cms-regression-test-auth-token';
const user={id:'00000000-0000-0000-0000-000000000001',email:'test@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
function accessToken(sequence:number){
 const payload={sub:user.id,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,session_id:'00000000-0000-0000-0000-00000000000'+sequence};
 return Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.test-signature';
}
async function mockAuth(page:Page,{mustChange=true,rejectMe=false,hangLogout=false,administrator=false,disabledProfile=false,newsReader=false,newsEditor=false}={}){
 let changed=!mustChange,loginCount=0,logoutCount=0;
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 await page.route(origin+'/**',async route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   const reply=(status:number,data:unknown)=>route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
   if(path==='/auth/v1/token'){
     const body=request.postDataJSON();
     const expected=mustChange&&changed?'New-unique-test-password!':'Temporary-test-password!';
     if(body?.password!==expected)return reply(400,{msg:'Invalid test login'});
     loginCount++;
     return reply(200,{access_token:accessToken(loginCount),refresh_token:'synthetic-refresh-'+loginCount,expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user});
   }
   if(path==='/auth/v1/logout'){
     logoutCount++;
     if(hangLogout){await new Promise(r=>setTimeout(r,5000));}
     // Simulate an API failure that the pinned SDK does not convert to a local logout.
     return reply(500,{msg:'Session logout failed'}).catch(()=>{});
   }
   if(path==='/functions/v1/cms-api/me'){
     if(disabledProfile)return reply(403,{error:'Konto nicht freigeschaltet'});
     if(rejectMe||(changed&&mustChange&&loginCount===1))return reply(401,{error:'Sitzung beendet'});
     return reply(200,{profile:{id:user.id,display_name:'Testkonto',active:true,must_change_password:!changed},permissions:administrator?['users.manage','roles.manage']:newsEditor?['news.read','news.update']:newsReader?['news.read']:[],productionWrites:false});
   }
   if(path==='/functions/v1/cms-api/change-password'){
     changed=true;
     return reply(200,{changed:true,signInAgain:true});
   }
   if(path==='/functions/v1/cms-api/drafts')return reply(200,{drafts:[]});
   if(path==='/auth/v1/user')return reply(200,user);
   return reply(404,{error:'Unexpected test path '+path});
 });
 return {logoutCount:()=>logoutCount};
}
async function login(page:Page,password='Temporary-test-password!'){
 await page.getByLabel('E-Mail',{exact:true}).fill(user.email);
 await page.getByLabel('Passwort',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Anmelden',exact:true}).click();
}
test('successful first password change returns to login despite logout failure',async({page})=>{
 const mock=await mockAuth(page);
 await page.goto('/');
 await page.evaluate(()=>localStorage.setItem('unrelated-cms-data','keep'));
 await login(page);
 await expect(page.getByRole('heading',{name:'Passwortwechsel erforderlich'})).toBeVisible();
 await page.getByLabel('Aktuelles Passwort',{exact:true}).fill('Temporary-test-password!');
 const newPasswords=page.locator('input[autocomplete="new-password"]');
 await expect(newPasswords).toHaveCount(2);
 await newPasswords.first().fill('New-unique-test-password!');
 await page.getByLabel('Neues Passwort wiederholen',{exact:true}).fill('New-unique-test-password!');
 await page.getByRole('button',{name:'Passwort ändern',exact:true}).click();
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toBeVisible();
 await expect(page.getByText('Passwort geändert. Bitte mit dem neuen Passwort anmelden.')).toBeVisible();
 expect(mock.logoutCount()).toBeGreaterThan(0);
 expect(await page.evaluate(key=>localStorage.getItem(key),storageKey)).toBeNull();
 expect(await page.evaluate(()=>localStorage.getItem('unrelated-cms-data'))).toBe('keep');
 await login(page,'New-unique-test-password!');
 await expect(page.getByText('Angemeldet als Testkonto.')).toBeVisible();
});
test('rejected CMS session is cleared automatically',async({page})=>{
 await mockAuth(page,{rejectMe:true});
 await page.goto('/');
 await login(page);
 await expect(page.getByText('Deine Sitzung ist beendet. Bitte melde dich erneut an.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),storageKey)).toBeNull();
});
test('manual logout returns to login even if logout request hangs',async({page})=>{
 await mockAuth(page,{mustChange:false,hangLogout:true});
 await page.goto('/');
 await login(page);
 await expect(page.getByText('Angemeldet als Testkonto.')).toBeVisible();
 await page.getByRole('button',{name:'Abmelden',exact:true}).click();
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toBeVisible({timeout:8000});
 expect(await page.evaluate(key=>localStorage.getItem(key),storageKey)).toBeNull();
});

test('disabled account cannot enter CMS even with successful Auth login',async({page})=>{
 await mockAuth(page,{mustChange:false,disabledProfile:true});
 await page.goto('/');
 await login(page);
 await expect(page.getByText('Konto nicht freigeschaltet. Bitte Administrator kontaktieren.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),storageKey)).toBeNull();
});
test('stale admin revision refreshes profile and lets admin confirm deactivation again',async({page})=>{
 await mockAuth(page,{mustChange:false,administrator:true});
 const target='00000000-0000-0000-0000-000000000002',adminRole='00000000-0000-0000-0000-000000000003',readerRole='00000000-0000-0000-0000-000000000004';
 let revision=1,active=true;
 const sent:number[]=[];
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 await page.route(origin+'/functions/v1/cms-api/administration',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   return route.fulfill({headers:cors,json:{
     revision,permissions:[],
     roles:[{id:adminRole,code:'admin',name:'Administrator',description:'',protected:true,permissions:['users.manage','roles.manage'],assignedCount:1},{id:readerRole,code:'reader',name:'Leser',description:'',protected:false,permissions:['news.read'],assignedCount:1}],
     users:[{id:user.id,email:user.email,confirmed:true,createdAt:user.created_at},{id:target,email:'reader@example.invalid',confirmed:true,createdAt:user.created_at}],
     profiles:[{id:user.id,displayName:'Testkonto',active:true,mustChangePassword:false,roleIds:[adminRole]},{id:target,displayName:'Testleser',active,mustChangePassword:revision===1,roleIds:[readerRole]}]
   }});
 });
 await page.route(origin+'/functions/v1/cms-api/admin-mutate',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   const body=route.request().postDataJSON();sent.push(body.expectedRevision);
   if(body.expectedRevision!==revision)return route.fulfill({status:409,headers:cors,json:{error:'Verwaltung wurde verändert. Bitte neu laden.'}});
   expect(body.command).toBe('user-save');expect(body.payload.id).toBe(target);expect(body.payload.active).toBe(false);
   active=false;revision++;
   return route.fulfill({headers:cors,json:{id:target,revision}});
 });
 await page.goto('/');await login(page);
 await page.getByRole('button',{name:'Benutzer & Rollen',exact:true}).click();
 const row=page.getByRole('row').filter({hasText:'reader@example.invalid'});
 await row.getByRole('button',{name:'Bearbeiten'}).click();
 const activeCheckbox=page.getByRole('checkbox',{name:'Konto freigeschaltet'});
 await expect(activeCheckbox).toBeChecked();
 revision=3; // A password change in a different session bumps the revision.
 page.on('dialog',dialog=>dialog.accept());
 await activeCheckbox.uncheck();
 await page.getByRole('button',{name:'Profil speichern'}).click();
 await expect(page.getByRole('alert')).toContainText('Aktueller Stand wurde geladen');
 await expect(activeCheckbox).toBeChecked();
 expect(sent).toEqual([1]); // No blind replay of administrative writes.
 await activeCheckbox.uncheck();
 await page.getByRole('button',{name:'Profil speichern'}).click();
 await expect(row).toContainText('Gesperrt');
 await expect(page.getByText('Änderung gespeichert.')).toBeVisible();
 expect(sent).toEqual([1,3]);
});

test('CMS sign-in requires only email and password without GitHub or public signup',async({page})=>{
 await mockAuth(page,{mustChange:false});
 await page.goto('/');
 await expect(page.getByLabel('E-Mail',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Passwort',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/GitHub anmelden|Registrieren/})).toHaveCount(0);
 await login(page);
 await expect(page.getByText('Angemeldet als Testkonto.')).toBeVisible();
});

test('read-only News loads collection, opens first entry, keeps publication disabled',async({page})=>{
 await mockAuth(page,{mustChange:false,newsReader:true});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 let contentCalls=0;
 await page.route(origin+'/functions/v1/cms-api/collection?*',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   expect(new URL(route.request().url()).searchParams.get('key')).toBe('news');
   return route.fulfill({headers:cors,json:{items:['beispiel-eins','beispiel-zwei'],revision:'a'.repeat(40)}});
 });
 await page.route(origin+'/functions/v1/cms-api/content?*',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   contentCalls++;
   const key=new URL(route.request().url()).searchParams.get('key');
   return route.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),headRevision:'a'.repeat(40),content:{title:key==='news:beispiel-eins'?'Beispiel-News eins':'Beispiel-News zwei',summary:'Test-Teaser',sections:[{type:'text',alignment:'left',body:'Testtext'}]},body:''}});
 });
 await page.goto('/');await login(page);
 await page.getByRole('button',{name:'News',exact:true}).click();
 await expect(page.getByText('2 Einträge aus GitHub geladen.')).toBeVisible();
 await expect(page.getByLabel('Eintrag',{exact:true})).toHaveValue('beispiel-eins');
 const first=page.locator('input[value="Beispiel-News eins"]');
 await expect(first).toBeVisible();
 await expect(first).toBeDisabled();
 await expect(first).toHaveCSS('background-color','rgb(232, 237, 240)');
 const controls=page.locator('fieldset.content-fields').locator('input,textarea,select,button');
 expect(await controls.count()).toBeGreaterThan(5);
 for(const control of await controls.all())await expect(control).toBeDisabled();
 await expect(page.getByRole('button',{name:'Entwurf bearbeiten',exact:true})).toHaveCount(0);
 await expect(page.getByText('Lesemodus',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Veröffentlichen (noch deaktiviert)'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeDisabled();
 await page.getByLabel('Eintrag',{exact:true}).selectOption('beispiel-zwei');
 await expect.poll(()=>contentCalls).toBe(2);
 await expect(page.locator('input[value="Beispiel-News zwei"]')).toBeVisible();
});

test('editor must deliberately enter draft mode; cancel or save returns to read-only view',async({page})=>{
 await mockAuth(page,{mustChange:false,newsEditor:true});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 let saved:any=null,postCount=0;
 const source={title:'Beispiel-News',summary:'Ein Testtext'};
 await page.route(origin+'/functions/v1/cms-api/collection?*',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   return route.fulfill({headers:cors,json:{items:['beispiel'],revision:'a'.repeat(40)}});
 });
 await page.route(origin+'/functions/v1/cms-api/content?*',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   return route.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),headRevision:'a'.repeat(40),content:source,body:''}});
 });
 await page.route(origin+'/functions/v1/cms-api/drafts',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(route.request().method()==='POST'){
     postCount++;
     const body=route.request().postDataJSON();expect(body.objectKey).toBe('news:beispiel');expect(body.operation).toBe('update');expect(body.baseRevision).toBe('b'.repeat(40));expect(body.expectedVersion).toBe(0);
     saved={id:'00000000-0000-0000-0000-000000000077',module:'news',object_key:'news:beispiel',owner_id:user.id,operation:'update',base_revision:body.baseRevision,version:1,content:body.content};
     return route.fulfill({headers:cors,json:{draft:saved}});
   }
   return route.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});
 });
 await page.goto('/');await login(page);
 await page.getByRole('button',{name:'News',exact:true}).click();
 const titleInput=page.locator('fieldset.content-fields input').first();
 const save=page.getByRole('button',{name:'Entwurf speichern',exact:true});
 const edit=page.getByRole('button',{name:'Entwurf bearbeiten',exact:true});
 await expect(titleInput).toHaveValue(source.title);
 await expect(titleInput).toBeDisabled();await expect(save).toBeDisabled();
 await expect(edit).toBeEnabled();await edit.click();
 await expect(titleInput).toBeEnabled();
 await expect(save).toBeDisabled();
 await titleInput.fill('Ungespeicherte Änderung');await expect(save).toBeEnabled();
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Bearbeitung abbrechen',exact:true}).click();
 await expect(titleInput).toHaveValue(source.title);await expect(titleInput).toBeDisabled();expect(postCount).toBe(0);
 await edit.click();await titleInput.fill('Privater Entwurf');await save.click();
 await expect(page.getByText('Entwurf privat in Supabase gespeichert.')).toBeVisible();
 await expect(titleInput).toHaveValue('Privater Entwurf');await expect(titleInput).toBeDisabled();await expect(save).toBeDisabled();
 await expect(page.getByRole('button',{name:'Veröffentlichen (noch deaktiviert)'})).toBeDisabled();
 expect(postCount).toBe(1);
});
