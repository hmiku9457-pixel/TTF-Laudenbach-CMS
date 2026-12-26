import {test,expect,type Page} from '@playwright/test';

const origin='https://cms-regression-test.supabase.co';
const storageKey='sb-cms-regression-test-auth-token';
const user={id:'00000000-0000-0000-0000-000000000001',email:'test@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
function accessToken(sequence:number){
 const payload={sub:user.id,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,session_id:'00000000-0000-0000-0000-00000000000'+sequence};
 return Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.test-signature';
}
async function mockAuth(page:Page,{mustChange=true,rejectMe=false,hangLogout=false,administrator=false,disabledProfile=false,newsReader=false,newsEditor=false,permissions:customPermissions=undefined}:{mustChange?:boolean;rejectMe?:boolean;hangLogout?:boolean;administrator?:boolean;disabledProfile?:boolean;newsReader?:boolean;newsEditor?:boolean;permissions?:string[]}={}){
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
     return reply(200,{profile:{id:user.id,display_name:'Testkonto',active:true,must_change_password:!changed},permissions:customPermissions??(administrator?['users.manage','roles.manage']:newsEditor?['news.read','news.update']:newsReader?['news.read']:[]),productionWrites:false});
   }
   if(path==='/functions/v1/cms-api/change-password'){
     changed=true;
     return reply(200,{changed:true,signInAgain:true});
   }
   if(path==='/functions/v1/cms-api/publications')return reply(200,{enabled:false,jobs:[]});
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
 const row=page.locator('.workspace-item').filter({hasText:'reader@example.invalid'});
 await row.click();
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
 await expect(page).toHaveTitle('TTF Laudenbach Content Management System');
 await expect(page.getByRole('heading',{name:'TTF Laudenbach Content Management System',exact:true})).toBeVisible();
 await login(page);
 await expect(page.getByText('Angemeldet als Testkonto.')).toBeVisible();
 await expect(page.locator('.brand-row small')).toHaveText('Content Management System');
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
 await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'News',exact:true}).click();
 await expect(page.getByText('2 Einträge aus GitHub geladen.')).toBeVisible();
 await expectEditorActionsAbove(page,'News','.workspace');
 await expect(page.locator('.workspace-item').filter({hasText:'beispiel-eins'})).toHaveAttribute('aria-pressed','true');
 const first=page.getByRole('textbox',{name:'Titel',exact:true});
 await expect(first).toBeVisible();
 await expect(first).toBeDisabled();
 await expect(first).toHaveValue('Beispiel-News eins');
 await expect(first).toHaveCSS('cursor','default');
 const controls=page.locator('fieldset.content-fields').locator('input,textarea,select,button');
 expect(await controls.count()).toBeGreaterThan(5);
 for(const control of await controls.all())await expect(control).toBeDisabled();
 await expect(page.getByRole('button',{name:'Entwurf bearbeiten',exact:true})).toHaveCount(0);
 await expect(page.getByText('Lesemodus',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Veröffentlichen (noch deaktiviert)'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeDisabled();
 await page.locator('.workspace-item').filter({hasText:'beispiel-zwei'}).click();
 await expect.poll(()=>contentCalls).toBe(2);
 await expect(first).toHaveValue('Beispiel-News zwei');
});

test('editor must deliberately enter draft mode; cancel or save returns to read-only view',async({page})=>{
 await mockAuth(page,{mustChange:false,newsEditor:true});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 let saved:any=null,postCount=0;
 await page.route(origin+'/functions/v1/cms-api/draft-ready',async r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});const req=r.request().postDataJSON();expect(req.expectedVersion).toBe(saved.version);saved={...saved,ready_for_publication:req.ready,version:saved.version+1};return r.fulfill({headers:cors,json:{draft:saved}});});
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
 await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'News',exact:true}).click();
 const titleInput=page.getByRole('textbox',{name:'Titel',exact:true});
 const save=page.getByRole('button',{name:'Entwurf speichern',exact:true});
 const edit=page.getByRole('button',{name:'Entwurf bearbeiten',exact:true});
 await expect(titleInput).toHaveValue(source.title);
 await expect(titleInput).toBeDisabled();await expect(save).toBeDisabled();
 await expect(edit).toBeEnabled();await edit.click();
 await expect(titleInput).toBeEnabled();
 await expect(save).toBeDisabled();
 await titleInput.fill('Ungespeicherte Änderung');await expect(save).toBeEnabled();
 await page.getByRole('button',{name:'Bearbeitung abbrechen',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('Ungespeicherte Änderung');await page.getByRole('button',{name:'Änderungen verwerfen',exact:true}).click();
 await expect(titleInput).toHaveValue(source.title);await expect(titleInput).toBeDisabled();expect(postCount).toBe(0);
 await edit.click();await titleInput.fill('Privater Entwurf');await save.click();
 await expect(page.getByText('Entwurf privat in Supabase gespeichert.')).toBeVisible();
 await expect(titleInput).toHaveValue('Privater Entwurf');await expect(titleInput).toBeDisabled();await expect(save).toBeDisabled();
 await expect(page.getByRole('button',{name:'Veröffentlichen (noch deaktiviert)'})).toHaveCount(0);
 expect(postCount).toBe(1);
 await page.getByRole('button',{name:'Zur Freigabe bereitstellen',exact:true}).click();await expect(page.getByRole('button',{name:'Freigabe zurückziehen',exact:true})).toBeVisible();expect(saved.ready_for_publication).toBe(true);
});

const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
const sidebar=(page:Page,name:string)=>page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name,exact:true});
async function expectEditorActionsAbove(page:Page,title:string,selector:string){
 const header=page.locator('.editor-header'),actions=header.getByRole('group',{name:'Entwurfsaktionen'}),area=page.locator(selector).first();
 await expect(header.locator('.editor-title h1')).toHaveText(title);
 await expect(actions.getByRole('button',{name:'Entwurf speichern',exact:true})).toBeVisible();
 await expect(area).toBeVisible();
 const a=await actions.boundingBox(),b=await area.boundingBox();
 expect(a&&b&&a.y+a.height<=b.y).toBeTruthy();
}

test('collapse navigation, filter draft list and open foreign draft read-only',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['news.read','news.update','news.publish','news.publish_others']});
 const revision='b'.repeat(40);
 const drafts=[{id:'one',owner_id:user.id,module:'news',object_key:'news:own',operation:'update',version:1,base_revision:revision,content:{title:'Eigener Testentwurf'}},{id:'two',owner_id:'foreign',module:'news',object_key:'news:other',operation:'update',version:2,base_revision:revision,content:{title:'Fremder Testentwurf'}}];
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>r.fulfill({headers:cors,json:{drafts}}));
 await page.route(origin+'/functions/v1/cms-api/collection?*',r=>r.fulfill({headers:cors,json:{items:['own','other']}}));
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:revision,content:{title:'Live'},body:''}}));
 await page.goto('/');await login(page);
 await page.getByRole('button',{name:'Navigation einklappen'}).click();await expect(page.locator('.production-shell')).toHaveClass(/nav-collapsed/);
 await page.getByRole('button',{name:'Navigation ausklappen'}).click();
 await sidebar(page,'Entwürfe').click();await page.getByRole('button',{name:'Fremde (1)'}).click();
 await expect(page.locator('.draft-row')).toHaveCount(1);await expect(page.locator('.draft-row')).toContainText('Fremder Testentwurf');
 await expect(page.getByText('Keine freigabebereiten und für dich veröffentlichbaren Entwürfe.')).toBeVisible();
 await page.getByRole('button',{name:'Öffnen',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Titel',exact:true})).toHaveValue('Fremder Testentwurf');await expect(page.getByRole('textbox',{name:'Titel',exact:true})).toBeDisabled();await expect(page.getByText('Fremder Entwurf · schreibgeschützt')).toBeVisible();
 await expect(page.getByRole('button',{name:'Entwurf bearbeiten'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Entwurf verwerfen'})).toHaveCount(0);
 await sidebar(page,'Entwürfe').click();await page.getByRole('button',{name:'Eigene (1)'}).click();await page.getByRole('button',{name:'Öffnen',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Titel',exact:true})).toHaveValue('Eigener Testentwurf');await expect(page.getByRole('textbox',{name:'Titel',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Entwurf bearbeiten'})).toBeEnabled();
});

test('team editor moves a player, edits QTTR and saves a private draft',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['teams.read','teams.update']});
 const roster={version:1,sourceRevisions:{adult:'a'.repeat(40),youth:'b'.repeat(40)},teams:[{id:'herren1',name:'Herren 1',captain:'',captainId:null},{id:'herren2',name:'Herren 2',captain:'',captainId:null}],players:[{id:'a',firstName:'Test',lastName:'Spieler',qttr:950,teamId:'herren1'},{id:'b',firstName:'Test',lastName:'Zwei',qttr:1100,teamId:null}]};
 let saved:any=null;
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'c'.repeat(40),content:{},rosterSeed:roster,body:''}}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});if(r.request().method()==='POST'){const body=r.request().postDataJSON();expect(body.module).toBe('teams');expect(body.expectedVersion).toBe(0);saved={id:'team-draft',owner_id:user.id,module:'teams',object_key:'teams:single',operation:'update',version:1,base_revision:body.baseRevision,content:body.content};return r.fulfill({headers:cors,json:{draft:saved}});}return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});});
 await page.goto('/');await login(page);await sidebar(page,'Mannschaften').click();
 const first=page.locator('.team-card').filter({has:page.getByRole('heading',{name:'Herren 1'})}),second=page.locator('.team-card').filter({has:page.getByRole('heading',{name:'Herren 2'})});
 await expectEditorActionsAbove(page,'Mannschaften','.team-workspace');
 await expect(first).toContainText('Test Spieler');await expect(page.getByRole('button',{name:'+ Spieler hinzufügen',exact:true})).toBeEnabled();await page.getByRole('button',{name:'+ Spieler hinzufügen',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'Schließen',exact:true}).click();
 await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await first.locator('.player-row').dragTo(second.locator('.team-drop'));
 await expect(second).toContainText('Test Spieler');await expect(first).not.toContainText('Test Spieler');
 await page.getByRole('button',{name:'Test Spieler bearbeiten',exact:true}).click();await page.getByLabel('QTTR',{exact:true}).fill('975');await page.getByRole('button',{name:'Übernehmen',exact:true}).click();await page.getByRole('checkbox',{name:'Test Spieler JES'}).check();
 await page.getByRole('button',{name:'Spielerstamm',exact:true}).click();
 await expect(page.locator('.team-card')).toHaveCount(0);
 await page.getByRole('checkbox',{name:'Test Spieler Inaktiv'}).check();
 await page.getByRole('button',{name:'Spieler importieren (OCR)'}).click();
 await page.getByLabel('Spieler OCR-Text').fill('Rang D-Rang Spieler Verein Q-TTR\n1 30647 m | Test Spieler TTF Laudenbach 980\n2 32522 w Anna Neu TTF Laudenbach 1100');
 await page.getByRole('button',{name:'Spieler erkennen und abgleichen'}).click();
 const newTarget=page.getByRole('combobox',{name:'Import Zuordnung Anna Neu'});
 const newRow=page.locator('.player-import-table tr').filter({has:newTarget});
 await expect(newRow).toHaveClass(/new-player-row/);await expect(newRow.locator('td').first()).toHaveCSS('background-color','rgb(255, 243, 220)');
 await expect(newRow.getByText('Neuer Spieler',{exact:true}).last()).toBeVisible();
 await newTarget.selectOption('a');await expect(newRow).not.toHaveClass(/new-player-row/);
 await newTarget.selectOption('new');await expect(newRow).toHaveClass(/new-player-row/);
 await page.getByRole('button',{name:'Geänderte, zugeordnete Spieler auswählen'}).click();await expect(page.getByRole('checkbox',{name:'Import Test Spieler übernehmen'})).toBeChecked();
 await page.getByRole('checkbox',{name:'Import Anna Neu übernehmen'}).check();
 await page.getByRole('checkbox',{name:'Alle ausgewählten Werte und Zuordnungen anhand des Originals geprüft.'}).check();
 await page.getByRole('button',{name:'Geprüfte Spieler übernehmen (2)'}).click();
 await page.locator('.team-editor').getByRole('button',{name:'Mannschaften',exact:true}).click();
 await expect(second).not.toContainText('Test Spieler');
 await page.getByRole('checkbox',{name:'Inaktive Spieler anzeigen'}).check();await expect(second).toContainText('Test Spieler');
 await page.getByRole('checkbox',{name:'Inaktive Spieler anzeigen'}).uncheck();await page.getByRole('textbox',{name:'Spieler suchen'}).fill('Test Spieler');await expect(second).toContainText('Test Spieler');
 await page.getByRole('button',{name:'Entwurf speichern'}).click();
 await expect(page.getByText('Entwurf privat in Supabase gespeichert.')).toBeVisible();
 expect(saved.content.roster.players.find((p:any)=>p.id==='a')).toMatchObject({teamId:'herren2',qttr:980,jes:true,inactive:true});
 await expect(page.locator('.draft-readiness button + .draft-state')).toHaveText('In Bearbeitung');
 expect(saved.content.roster.players.filter((p:any)=>p.id==='a')).toHaveLength(1);expect(saved.content.roster.players.find((p:any)=>p.firstName==='Anna')).toMatchObject({teamId:null,qttr:1100,inactive:false});
 await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('navigation live preview changes locally, and list selection remains usable in read mode',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['navigation.read','navigation.update','links.read']});
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>{const key=new URL(r.request().url()).searchParams.get('key');return r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content:key==='navigation:single'?{menu:[{target:'home'},{target:'club'}],footer:[{target:'contact'}],copyright:'Verein',show_sponsors:true}:{tt:[{name:'Test',url:'https://example.invalid'}],sports:[],other:[]},body:''}});});
 await page.goto('/');await login(page);await sidebar(page,'Navigation').click();
 await expect(page.locator('.preview-menu')).toContainText('Startseite');
 await expectEditorActionsAbove(page,'Navigation','.compact-editor');
 await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await page.getByLabel('Eigene Beschriftung (optional)').fill('Neue Startseite');
 await expect(page.locator('.preview-menu')).toContainText('Neue Startseite');
 await page.locator('.workspace-item').filter({hasText:'Unser Verein'}).click();
 await expect(page.getByLabel('Ziel',{exact:false}).first()).toHaveValue('club');
 await page.getByRole('button',{name:'Bearbeitung abbrechen'}).click();await page.getByRole('button',{name:'Änderungen verwerfen',exact:true}).click();
 await expect(page.locator('.preview-menu')).toContainText('Startseite');await expect(page.locator('.preview-menu')).not.toContainText('Neue Startseite');
 await sidebar(page,'Links').click();await expectEditorActionsAbove(page,'Links','.compact-editor');await expect(page.getByLabel('Bezeichnung')).toBeDisabled();await expect(page.getByRole('button',{name:'Entwurf bearbeiten'})).toHaveCount(0);
});

test('password reset result appears beside the selected account action and does not submit form',async({page})=>{
 await mockAuth(page,{mustChange:false,administrator:true});
 const target='00000000-0000-0000-0000-000000000002',role='00000000-0000-0000-0000-000000000003';
 await page.route(origin+'/functions/v1/cms-api/administration',r=>r.fulfill({headers:cors,json:{revision:1,permissions:[],roles:[{id:role,code:'reader',name:'Leser',description:'',protected:false,permissions:['news.read'],assignedCount:1}],users:[{id:user.id,email:user.email,confirmed:true},{id:target,email:'reader@example.invalid',confirmed:true}],profiles:[{id:user.id,displayName:'Admin',active:true,roleIds:[role]},{id:target,displayName:'Testleser',active:true,roleIds:[role]}]}}));
 await page.route(origin+'/functions/v1/cms-api/password-reset',r=>r.fulfill({headers:cors,json:{temporaryPassword:'Synthetic-reset-only!'}}));
 await page.goto('/');await login(page);await sidebar(page,'Benutzer & Rollen').click();await page.locator('.workspace-item').filter({hasText:'reader@example.invalid'}).click();
 page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Passwort zurücksetzen'}).click();
 await expect(page.locator('.workspace-detail .password-notice').getByLabel('Temporäres Passwort')).toHaveValue('Synthetic-reset-only!');
 await page.getByRole('button',{name:'Schließen',exact:true}).click();await expect(page.getByLabel('Temporäres Passwort')).toHaveCount(0);
 await page.getByRole('button',{name:'Rollen',exact:true}).click();await expect(page.locator('.workspace-list')).toContainText('Leser');await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Leser');
});

test('schedule OCR text correction shows original screenshot and marks changed team',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['schedules.read','schedules.update']});
 const row={datum:'Sa., 16.01.2027',heim:'TTF Laudenbach',gast:'TSV Beispiel',ergebnis:null,uhrzeit:'18:30',spielort:'1'};
 const unchanged={...row,datum:'So., 17.01.2027',gast:'TSV Gleich',uhrzeit:'15:00'};
 const teams=Object.fromEntries(['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].map(t=>[t,{revision:'b'.repeat(40),rows:t==='Herren1'?[row,unchanged]:[]}]));
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),teams}}));
 await page.goto('/');await login(page);await sidebar(page,'Spielpläne').click();
 await expectEditorActionsAbove(page,'Spielpläne','.workspace');
 await expect(page.locator('.sport-schedules th')).toHaveText(['Datum','Uhrzeit','Heim','Gast','Spielort']);
 await expect(page.locator('.sport-schedules tbody tr').first().getByRole('textbox',{name:/Datum/})).toHaveValue(row.datum);
 await expect(page.locator('.sport-schedules tbody tr').first()).not.toContainText(row.datum);
 await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();await page.getByRole('button',{name:/Screenshot-Import/}).click();
 await page.locator('input[type=file]').setInputFiles({name:'original.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ywAAAAASUVORK5CYII=','base64')});
 await expect(page.getByRole('img',{name:'Screenshot original.png',exact:true})).toBeVisible();
 await page.getByLabel('OCR-Text').fill('So. 17.01.2027 15:00 1 TTF Laudenbach TSV Gleich');
 await page.getByRole('button',{name:'Daten erkennen und zuordnen'}).click();
 await expect(page.getByText('Keine Terminänderungen erkannt.',{exact:true})).toBeVisible();
 await expect(page.locator('.import-game')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Geprüfte Werte in Entwurf übernehmen'})).toBeDisabled();
 await page.getByLabel('OCR-Text').fill('Sa. 23.01.2027 19:45 2 TTF Laudenbach TSV Beispiel\nSo. 17.01.2027 15:00 1 TTF Laudenbach TSV Gleich');await page.getByRole('button',{name:'Daten erkennen und zuordnen'}).click();
 await expect(page.getByText('Terminänderung',{exact:true})).toBeVisible();
 await expect(page.locator('.import-game')).toHaveCount(1);
 await expect(page.getByText('1 unveränderte Partie ausgeblendet.',{exact:true})).toBeVisible();
 await page.getByLabel('Alle ausgewählten Werte und Zuordnungen anhand des Originals geprüft.').check();
 await page.getByRole('button',{name:'Geprüfte Werte in Entwurf übernehmen'}).click();
 await expect(page.locator('.workspace-item').filter({hasText:'Herren 1'})).toContainText('Ungespeichert');
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeEnabled();
});

test('ranking displays full preview and stages a report from an own score draft',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await mockAuth(page,{mustChange:false,permissions:['ranking.read','ranking.update','results.read']});
 const players=['Anna Beispiel','Bert Beispiel','Clara Beispiel'];
 const fixture={key:'fixture-one',datum:'2026-12-12',heim:'TTF Laudenbach',gast:'TSV Beispiel',ergebnis:null,status:'ergebnis-fehlt',teams:[1],editable:false,revision:null,previousPlayers:[]};
 await page.route(origin+'/functions/v1/cms-api/ranking-data',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),ranking:{saison:'2026/27',begegnungen:[fixture],spieler:players.map(name=>({name,eligible:true})),standings:players.map((name,i)=>({name,rang:i+1,spiele:10-i}))},resultOverlay:{results:{'fixture-one':'9:4'},warning:''}}}));
 await page.goto('/');await login(page);await sidebar(page,'Ewige Rangliste').click();
 const preview=page.locator('.ranking-preview');
 await expectEditorActionsAbove(page,'Ewige Rangliste','.ranking-workspace');
 await expect(preview).toContainText('Anna Beispiel');
 await expect(preview.getByRole('heading')).toHaveCSS('color','rgb(23, 35, 49)');
 await expect(preview.getByRole('table')).toHaveCSS('color','rgb(23, 35, 49)');
 await expect(preview.getByRole('row')).toHaveCount(4); // table header and all three players
 await expect(page.locator('.ranking-list .tag.missing')).toHaveText('Spielbericht fehlt');
 await expect.poll(async()=>preview.evaluate(el=>Math.abs(el.getBoundingClientRect().bottom-(window.innerHeight-12)))).toBeLessThan(4);
 await page.getByRole('button',{name:/TTF Laudenbach – TSV Beispiel/}).click();
 await expect(page.getByText('Ergebnis aus deinem privaten Entwurf.',{exact:false})).toBeVisible();
 for(const name of players)await page.getByRole('checkbox',{name,exact:true}).check();
 await page.getByRole('checkbox',{name:'Tatsächliche vollständige Aufstellung bestätigt'}).check();await page.getByRole('button',{name:'Bericht vormerken'}).click();
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeEnabled();
 await expect(preview).toContainText('10 → 11');
 await expect(page.locator('.ranking-list .tag.saved')).toHaveText('Vorgemerkt');
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toHaveCSS('background-color','rgb(33, 103, 177)');
 await expect(preview.locator('tbody tr.changed')).toHaveCount(3);
 await expect(preview.locator('tbody tr.changed').first()).toHaveCSS('color','rgb(21, 78, 50)');
 await expect(preview.locator('.rank-delta').first()).toHaveText('+1');
 await preview.getByRole('textbox',{name:'Rangliste durchsuchen'}).fill('Anna');
 await expect(preview.locator('tbody tr')).toHaveCount(1);
});

test('result OCR hides identical confirmed scores but shows new, different and incomplete scores',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['results.read','results.update']});
 const row={datum:'Sa., 12.12.2026',heim:'TTF Laudenbach',gast:'TSV Gleich',ergebnis:'9:2',status:'gespielt',uhrzeit:'18:30',spielort:'1'};
 const rows=[row,{...row,gast:'TSV Neu',ergebnis:null,status:'geplant'},{...row,gast:'TSV Korrektur',ergebnis:'9:4'},{...row,gast:'TSV Luecke',ergebnis:null,status:'geplant'}];
 const teams=Object.fromEntries(['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].map(t=>[t,{revision:'b'.repeat(40),rows:t==='Herren1'?rows:[]}]));
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),teams}}));
 await page.goto('/');await login(page);await sidebar(page,'Ergebnisse').click();await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();await page.getByRole('button',{name:/Screenshot-Import/}).click();
 await page.getByLabel('OCR-Text').fill('Sa. 12.12.2026 18:30 1 TTF Laudenbach TSV Gleich 9:2');
 await page.getByRole('button',{name:'Daten erkennen und zuordnen'}).click();
 await expect(page.getByText('Keine neuen oder abweichenden Ergebnisse erkannt.',{exact:true})).toBeVisible();
 await expect(page.locator('.import-game')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Geprüfte Werte in Entwurf übernehmen'})).toBeDisabled();
 await page.getByLabel('OCR-Text').fill(['Sa. 12.12.2026 18:30 1 TTF Laudenbach TSV Gleich 9:2','Sa. 12.12.2026 18:30 1 TTF Laudenbach TSV Neu 9:5','Sa. 12.12.2026 18:30 1 TTF Laudenbach TSV Korrektur 9:6','Sa. 12.12.2026 18:30 1 TTF Laudenbach TSV Luecke 9:'].join('\n'));
 await page.getByRole('button',{name:'Daten erkennen und zuordnen'}).click();
 await expect(page.locator('.import-game')).toHaveCount(3);
 await expect(page.getByText('1 unverändertes Ergebnis ausgeblendet.',{exact:true})).toBeVisible();
 await expect(page.getByText('Neues Ergebnis',{exact:true})).toBeVisible();
 await expect(page.getByText('Korrektur',{exact:true})).toBeVisible();
 await expect(page.getByText('Prüfung erforderlich',{exact:true})).toBeVisible();
});

test('ranking jumps to the exact missing result and overdue tags disappear on entry',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['ranking.read','ranking.update','results.read','results.update']});
 const today=new Date().toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'});
 const fixture={key:'missing',datum:'2000-12-12',heim:'TTF Laudenbach III',gast:'TSV Beispiel',ergebnis:null,status:'ergebnis-fehlt',teams:[3],editable:false,revision:null,previousPlayers:[]};
 const past={datum:'Di., 12.12.2000',heim:fixture.heim,gast:fixture.gast,ergebnis:null,uhrzeit:'18:30',spielort:'1'};
 const rows=[past,{...past,gast:'TSV Heute',datum:today},{...past,gast:'TSV Zukunft',datum:'Fr., 16.01.2099'},{...past,gast:'TSV Gespielt',ergebnis:'9:2'}];
 const teams=Object.fromEntries(['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].map(t=>[t,{revision:'b'.repeat(40),rows:t==='Herren3'?rows:[]}]));
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),teams}}));
 await page.route(origin+'/functions/v1/cms-api/ranking-data',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),ranking:{saison:'2026/27',begegnungen:[fixture],spieler:[],standings:[]}}}));
 await page.goto('/');await login(page);await sidebar(page,'Ewige Rangliste').click();
 await page.getByRole('button',{name:/TTF Laudenbach III – TSV Beispiel/}).click();
 await page.getByRole('button',{name:'Ergebnis erfassen',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Ergebnisse',exact:true})).toBeVisible();
 await expectEditorActionsAbove(page,'Ergebnisse','.workspace');
 const team=page.locator('.workspace-item').filter({hasText:'Herren 3'}),card=page.locator('.result-card.result-target');
 await expect(team).toHaveAttribute('aria-pressed','true');await expect(team).toContainText('1 Ergebnis fehlt');
 await expect(card).toContainText('TSV Beispiel');await expect(card).toHaveClass(/result-missing/);
 await expect(card.locator('.result-card-head .tag')).toHaveText('Ergebnis fehlt');
 await expect(card.locator('.result-card-match strong')).toHaveText([fixture.heim,fixture.gast]);
 await expect(card.locator('.result-card-match input')).toBeVisible();
 await expect(page.locator('.result-missing')).toHaveCount(1);
 await expect(card.getByRole('textbox')).toBeFocused();
 await card.getByRole('textbox').fill('9:4');
 await expect(team).not.toContainText('Ergebnis fehlt');await expect(page.locator('.result-missing')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeEnabled();
});

test('ranking navigation warns for unsaved reports but not after jsonb-reordered save',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['ranking.read','ranking.update']});
 const players=['Anna Beispiel','Bert Beispiel','Clara Beispiel'];
 const fixture={key:'fixture-one',datum:'2026-12-12',heim:'TTF Laudenbach',gast:'TSV Beispiel',ergebnis:'9:4',status:'fehlt',teams:[1],editable:false,revision:null,previousPlayers:[]};
 await page.route(origin+'/functions/v1/cms-api/ranking-data',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),ranking:{saison:'2026/27',begegnungen:[fixture],spieler:players.map(name=>({name,eligible:true})),standings:[]}}}));
 let saved:any=null;
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
  if(r.request().method()==='POST'){const body=r.request().postDataJSON();saved={id:'ranking-draft',owner_id:user.id,module:'ranking',object_key:'ranking:batch',version:1,operation:'update',base_revision:body.baseRevision,content:{...body.content,reports:body.content.reports.map((x:any)=>({key:x.key,players:x.players,revision:x.revision,confirmed:x.confirmed,expectedResult:x.expectedResult}))}};return r.fulfill({headers:cors,json:{draft:saved}});}
  return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});
 });
 await page.route(origin+'/functions/v1/cms-api/draft-ready',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
  const body=r.request().postDataJSON();expect(body.id).toBe(saved.id);saved={...saved,ready_for_publication:body.ready};
  return r.fulfill({headers:cors,json:{draft:saved}});
 });
 await page.goto('/');await login(page);await sidebar(page,'Ewige Rangliste').click();
 await page.getByRole('button',{name:/TTF Laudenbach – TSV Beispiel/}).click();
 for(const name of players)await page.getByRole('checkbox',{name,exact:true}).check();
 await page.getByRole('checkbox',{name:'Tatsächliche vollständige Aufstellung bestätigt'}).check();await page.getByRole('button',{name:'Bericht vormerken'}).click();
 const warnings:string[]=[];page.on('dialog',d=>{warnings.push(d.message());return d.dismiss();});
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('dialog')).toContainText('Spielberichte');await page.getByRole('button',{name:'Weiter bearbeiten'}).click();expect(warnings).toHaveLength(0);
 await expect(page.getByRole('heading',{name:'Ewige Rangliste',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Entwurf speichern'}).click();
 await expect(page.getByText('Ranglistenentwurf gespeichert.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeDisabled();
 await page.getByRole('button',{name:'Zur Freigabe bereitstellen',exact:true}).click();
 const readiness=page.locator('.ranking-actions .draft-readiness');
 await expect(readiness.getByRole('button',{name:'Freigabe zurückziehen',exact:true})).toBeVisible();
 await expect(readiness.locator('.draft-state')).toHaveText('Freigabebereit');
 await expect(readiness.locator('button + .draft-state')).toHaveCount(1);
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();expect(warnings).toHaveLength(0);
});

test('draft review shows compact sport changes with trustworthy previous values',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['results.read','tables.read','schedules.read']});
 const revision='a'.repeat(40),row={datum:'Sa., 12.12.2026',heim:'TTF Laudenbach',gast:'TSV Beispiel',ergebnis:null,uhrzeit:'18:30',spielort:'1'};
 const key=JSON.stringify([row.datum,row.heim,row.gast]);
 const drafts=[
  {id:'result',module:'results',base_revision:revision,content:{changes:[{team:'Herren1',key,changes:{ergebnis:'9:4'}}]}},
  {id:'table',module:'tables',base_revision:revision,content:{changes:[{team:'Herren2',key:'TTF Laudenbach II',changes:{siege:'3',spiele:'30:20'}}]}},
  {id:'schedule',module:'schedules',base_revision:'b'.repeat(40),content:{changes:[{team:'Herren1',key,changes:{datum:'Sa., 19.12.2026',uhrzeit:'19:00'}}]}}
 ].map(d=>({...d,owner_id:user.id,version:1,operation:'update',object_key:d.module+':batch'}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>r.fulfill({headers:cors,json:{drafts}}));
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>{const module=new URL(r.request().url()).searchParams.get('module');return r.fulfill({headers:cors,json:{head:revision,teams:{Herren1:{rows:[row]},Herren2:{rows:module==='tables'?[{mannschaft:'TTF Laudenbach II',siege:'2',spiele:'21:16'}]:[]}}}});});
 await page.route(origin+'/functions/v1/cms-api/draft-checks',r=>r.fulfill({headers:cors,json:{checks:drafts.map(d=>({id:d.id,version:1,status:'editing'}))}}));
 await page.goto('/');await login(page);await sidebar(page,'Entwürfe').click();
 const summaries=page.locator('.sport-draft-summary');await expect(summaries).toHaveCount(3);
 await expect(summaries.filter({hasText:'Ergebnis'})).toContainText('— → 9:4');
 await expect(summaries.filter({hasText:'Spielverhältnis'})).toContainText('21:16 → 30:20');
 await expect(summaries.filter({hasText:'19:00'})).toContainText('Abweichende Basis');
 await expect(summaries.filter({hasText:'19:00'})).not.toContainText('18:30');
});

test('roster import conflict identifies player and permits explicit JES resolution',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['teams.read','teams.update']});
 const roster={version:1,sourceRevisions:{adult:'a'.repeat(40),youth:'b'.repeat(40)},teams:[{id:'herren1',name:'Herren 1',captain:'',captainId:null},{id:'jugend1',name:'Jugend 1',youth:true,captain:'',captainId:null}],players:[{id:'a',firstName:'Test',lastName:'Spieler',qttr:950,teamId:null,jes:false,importConflict:['herren1','jugend1']}]};
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'c'.repeat(40),content:{},rosterSeed:roster,body:''}}));
 await page.goto('/');await login(page);await sidebar(page,'Mannschaften').click();
 const conflict=page.locator('.roster-conflicts');await expect(conflict).toContainText('Test Spieler');await expect(conflict).toContainText('Herren 1 · Jugend 1');
 await conflict.getByRole('button',{name:'Zuordnung klären'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog.getByRole('button',{name:'Zuordnung übernehmen'})).toBeDisabled();
 await dialog.getByLabel('JES (Jugendersatzspieler)').check();
 await dialog.getByLabel('Mannschaft',{exact:true}).selectOption('jugend1');await dialog.getByLabel('Weitere Mannschaft',{exact:true}).selectOption('herren1');
 await dialog.getByRole('button',{name:'Zuordnung übernehmen'}).click();
 await expect(conflict).toHaveCount(0);await expect(page.locator('.team-card').filter({hasText:'Test Spieler (JES)'})).toHaveCount(2);
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeEnabled();
});

test('audit is role-gated, displays metadata and filters imports without page overflow on mobile',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['audit.read','results.read','publications.read']});
 await page.setViewportSize({width:390,height:844});
 const event={id:52,created_at:'2026-12-19T10:00:00Z',actor_name:'Testkonto',action:'publication.published',module:null,object_label:null,metadata:{commit:'a'.repeat(40)},objects:[{module:'results',objectKey:'results:batch',version:2,author:'Redakteur'}]};
 const imported={...event,id:51,action:'import.reviewed',module:'results',object_label:'results:batch',metadata:{source:'screenshot-text'},objects:[]};
 await page.route(origin+'/functions/v1/cms-api/audit?*',r=>r.fulfill({headers:cors,json:{items:new URL(r.request().url()).searchParams.get('group')==='import'?[imported]:[event],next:null}}));
 await page.route(origin+'/functions/v1/cms-api/operations',r=>r.fulfill({headers:cors,json:{checkedAt:'2026-12-19T10:00:00Z',dataUpdates:[{label:'Spielplan und Ergebnisse',changedAt:'2026-12-19T09:00:00Z',available:true}],imports:[{id:'scraper.yml',label:'Legacy-Scraper',mode:'Stillgelegt laut Projektkonzept',available:true,runs:[]}],website:null}}));
 await page.goto('/');await login(page);await expect(page.getByRole('heading',{name:'Betriebsstatus'})).toBeVisible();
 await expect(page.getByText('Legacy-Scraper', {exact:true})).toBeVisible();
 await sidebar(page,'Aktivitätenprotokoll').click();
 await expect(page.getByText('Autor: Redakteur',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Importe',exact:true}).click();
 await expect(page.getByText('Geprüfter Screenshot-/Textimport gespeichert')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Importverlauf (GitHub Actions)'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});

test('user without audit.read does not see the audit navigation',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['news.read','news.update']});
 await page.goto('/');await login(page);
 await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();
 await expect(sidebar(page,'Aktivitätenprotokoll')).toHaveCount(0);
});

test('insecure non-local origin does not offer login or initialize Auth',async({page})=>{
 let authRequests=0;
 await page.route(origin+'/**',r=>{authRequests++;return r.abort();});
 await page.route('http://cms-http-test.invalid/**',async r=>{
  const u=new URL(r.request().url());const response=await r.fetch({url:'http://127.0.0.1:4174'+u.pathname+u.search});await r.fulfill({response});
 });
 await page.goto('http://cms-http-test.invalid/');
 await expect(page.getByRole('heading',{name:'HTTPS-Verbindung erforderlich'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toHaveCount(0);
 expect(authRequests).toBe(0);
});


async function broadcastSessionRefresh(page:Page){
 await page.evaluate(key=>{
  const session=JSON.parse(localStorage.getItem(key)!);
  const channel=new BroadcastChannel(key);
  channel.postMessage({event:'TOKEN_REFRESHED',session});channel.close();
 },storageKey);
}
test('same-user session refresh preserves current editor and unsaved content while rights revalidate',async({page})=>{
 await mockAuth(page,{mustChange:false,newsEditor:true});
 await page.route(origin+'/functions/v1/cms-api/collection?*',r=>r.fulfill({headers:cors,json:{items:['beispiel'],revision:'a'.repeat(40)}}));
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),headRevision:'a'.repeat(40),content:{title:'Beispiel-News',summary:'Test'},body:''}}));
 await page.goto('/');await login(page);
 await sidebar(page,'News').click();
 const title=page.getByRole('textbox',{name:'Titel',exact:true});
 await expect(title).toHaveValue('Beispiel-News');
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();
 await title.fill('Ungespeicherte Eingabe');
 let release:()=>void=()=>{};
 const pending=new Promise<void>(r=>{release=r;});
 let checks=0;
 await page.route(origin+'/functions/v1/cms-api/me',async r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
  checks++;await pending;
  return r.fulfill({headers:cors,json:{profile:{id:user.id,display_name:'Testkonto',active:true,must_change_password:false},permissions:['news.read','news.update'],productionWrites:false}});
 });
 await broadcastSessionRefresh(page);
 await expect.poll(()=>checks).toBeGreaterThan(0);
 try{
  await expect(title).toHaveValue('Ungespeicherte Eingabe');
  await expect(title).toBeEnabled();
  await expect(page.getByRole('button',{name:'Entwurf speichern',exact:true})).toBeEnabled();
 }finally{release();}
 await expect(title).toHaveValue('Ungespeicherte Eingabe');
 await expect(sidebar(page,'News')).toHaveAttribute('aria-current','page');
 // If the server invalidates this session on a later refresh, the existing logout stays mandatory.
 await page.route(origin+'/functions/v1/cms-api/me',r=>r.fulfill({status:r.request().method()==='OPTIONS'?204:401,headers:cors,json:{error:'Sitzung beendet'}}));
 await broadcastSessionRefresh(page);
 await expect(page.getByRole('button',{name:'Anmelden',exact:true})).toBeVisible();
 await expect(page.getByText('Deine Sitzung ist beendet. Bitte melde dich erneut an.')).toBeVisible();
});

test('D.2 gallery preview, multi-selection and private reference save',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['galleries.read','galleries.update','media.read','media.create']});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 const photo='/assets/images/gallery/a.jpg',ref='cms-media:00000000-0000-0000-0000-000000000123';
 const initial={albums:[{id:'one',title:'Testalbum',images:[photo],image_descriptions:[]}]};
 let saved:any=null;
 await page.route(origin+'/functions/v1/cms-api/media',r=>r.fulfill({headers:cors,json:{items:[{ref,filename:'Testfoto.jpg',mime_type:'image/jpeg',size_bytes:150,private:true,preview:origin+'/test-photo'},{ref:photo,filename:'a.jpg',mime_type:'image/jpeg',size_bytes:100,private:false}]}}));
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content:initial,body:''}}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});if(r.request().method()==='POST'){const body=r.request().postDataJSON();expect(body.content.albums[0].images).toEqual([photo,ref]);expect(JSON.stringify(body)).not.toContain('test-photo');saved={id:'00000000-0000-0000-0000-000000000077',module:'galleries',object_key:'albums:single',owner_id:user.id,operation:'update',base_revision:body.baseRevision,version:1,content:body.content};return r.fulfill({headers:cors,json:{draft:saved}});}return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});});
 await page.goto('/');await login(page);await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'Galerien',exact:true}).click();
 await page.getByRole('button',{name:/Testalbum/}).click();await expect(page.getByRole('button',{name:'+ Fotos hinzufügen'})).toHaveCount(0);
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();
 await page.getByRole('button',{name:'+ Fotos hinzufügen'}).click();await page.getByRole('dialog').getByRole('button',{name:/Testfoto.jpg/}).click();await page.getByRole('button',{name:'Auswahl übernehmen (1)'}).click();
 await page.getByRole('button',{name:'Entwurf speichern',exact:true}).click();await expect.poll(()=>saved?.version).toBe(1);
});

test('D.3 visual editor writes Markdown, shows live preview and preserves read-only mode',async({page})=>{
 await mockAuth(page,{mustChange:false,newsEditor:true});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 const source={title:'Visueller Test',sections:[{type:'text',alignment:'left',body:'Vorhandener **Text**'}]};let saved:any=null;
 await page.route(origin+'/functions/v1/cms-api/collection?*',r=>r.fulfill({headers:cors,json:{items:['beispiel'],revision:'a'.repeat(40)}}));
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content:source,body:''}}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});if(r.request().method()==='POST'){const b=r.request().postDataJSON();expect(b.content.sections[0].body).toContain('Neuer Text');saved={id:'00000000-0000-0000-0000-000000000078',module:'news',object_key:'news:beispiel',owner_id:user.id,operation:'update',base_revision:b.baseRevision,version:1,content:b.content};return r.fulfill({headers:cors,json:{draft:saved}});}return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});});
 await page.goto('/');await login(page);await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'News',exact:true}).click();
 const visual=page.getByRole('textbox',{name:'Visueller Texteditor'});
 await expect(visual).toHaveAttribute('contenteditable','false');await expect(visual.locator('strong')).toHaveText('Text');
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();await expect(visual).toHaveAttribute('contenteditable','true');
 await visual.fill('Neuer Text');await expect(page.locator('.canvas-website')).toContainText('Neuer Text');
 await expect(page.locator('.document-preview')).toHaveCount(0);
 await page.context().route('https://www.ttf-laudenbach.de/**',r=>r.fulfill({status:200,body:''}));
 const simulation=page.getByRole('link',{name:'Seitensimulation öffnen ↗'});await expect(simulation).toHaveAttribute('href',/preview\.html#blob%3A/);await expect(simulation).toHaveAttribute('target','_blank');const href=await simulation.getAttribute('href');const popup=page.context().waitForEvent('page',{timeout:4000}).catch(()=>null);await simulation.click();const opened=await popup;const preview=opened||await page.context().newPage();if(!opened){console.warn('Chromium did not emit a popup event; validating the native target-blank URL in a separate tab instead.');await preview.goto(new URL(href!,page.url()).href);}await expect.poll(()=>preview.url()).toMatch(/preview\.html#blob%3A/);const surface=preview.frameLocator('#preview');await expect(surface.locator('body')).toContainText('Neuer Text');await expect(surface.locator('body')).toContainText('PRIVATE SEITENSIMULATION');await preview.close();
 await page.getByRole('button',{name:'Entwurf speichern',exact:true}).click();await expect.poll(()=>saved?.version).toBe(1);await expect(visual).toHaveAttribute('contenteditable','false');
});

test('D.2.1 album deactivation is a private draft and can be reversed',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['galleries.read','galleries.update']});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 const album={id:'one',title:'Testalbum',images:['/assets/images/gallery/a.jpg'],image_descriptions:[]};let saved:any=null;
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content:{albums:[album]},body:''}}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});if(r.request().method()==='POST'){const body=r.request().postDataJSON();expect(body.content.albums).toEqual([]);expect(body.content.inactive_albums).toEqual([album]);saved={id:'00000000-0000-0000-0000-000000000077',module:'galleries',object_key:'albums:single',owner_id:user.id,operation:'update',base_revision:body.baseRevision,version:1,content:body.content};return r.fulfill({headers:cors,json:{draft:saved}});}return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});});
 await page.goto('/');await login(page);await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'Galerien',exact:true}).click();
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();
 await page.getByRole('button',{name:'Deaktivieren',exact:true}).click();await expect(page.getByText('Inaktiv · Entwurf',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Entwurf speichern',exact:true}).click();await expect.poll(()=>saved?.version).toBe(1);
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();await page.getByRole('button',{name:'Aktivieren',exact:true}).click();await expect(page.locator('.album-card .status-tag')).toHaveText('Aktiv');
});

test('D.2.1 mediathek marks live file and removes own staged file via explicit actions',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['media.read','media.create','media.delete']});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
 const live='/assets/images/gallery/a.jpg',privateRef='cms-media:00000000-0000-0000-0000-000000000123';let marked=false,removed=false;
 await page.route(origin+'/functions/v1/cms-api/media',r=>r.fulfill({headers:cors,json:{items:[{ref:live,filename:'Livefoto.jpg',mime_type:'image/jpeg',size_bytes:100,private:false,marked,markedByMe:marked},...(!removed?[{ref:privateRef,filename:'Privatfoto.jpg',mime_type:'image/jpeg',size_bytes:150,private:true}]:[])]}}));
 await page.route(origin+'/functions/v1/cms-api/media-mark',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});const b=r.request().postDataJSON();expect(b.ref).toBe(live);marked=b.mark;return r.fulfill({headers:cors,json:{marked}});});
 await page.route(origin+'/functions/v1/cms-api/media-remove',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});expect(r.request().postDataJSON().ref).toBe(privateRef);removed=true;return r.fulfill({headers:cors,json:{removed:true}});});
 await page.goto('/');await login(page);await page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('button',{name:'Mediathek',exact:true}).click();
 await page.getByRole('button',{name:/Livefoto.jpg/}).click();await page.getByRole('button',{name:'Zur Löschung vormerken',exact:true}).click();await expect(page.getByRole('button',{name:'Löschvormerkung aufheben'})).toBeVisible();
 await page.getByRole('button',{name:'Schließen',exact:true}).click();await page.getByRole('button',{name:/Privatfoto.jpg/}).click();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Privaten Upload entfernen',exact:true}).click();await expect.poll(()=>removed).toBe(true);await expect(page.getByRole('button',{name:/Privatfoto.jpg/})).toHaveCount(0);
});

test('D.4 marked public media requires a separate checked deletion preview and explicit confirmation',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['media.read','media.delete','media.publish','media.publish_self']});
 const ref='/assets/images/gallery/d4-test.jpg',head='a'.repeat(40),blobSha='b'.repeat(40);let committed=false,checks=0,writes=0;
 await page.route(origin+'/functions/v1/cms-api/media',r=>r.fulfill({headers:cors,json:{items:committed?[]:[{ref,filename:'D4 Testfoto.jpg',mime_type:'image/jpeg',size_bytes:100,private:false,marked:true,markedByMe:true,canReleaseDeletion:true}]}}));
 await page.route(origin+'/functions/v1/cms-api/media-delete-preview',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});expect(r.request().postDataJSON().ref).toBe(ref);checks++;return r.fulfill({headers:cors,json:{head,enabled:true,ref,markOwner:user.id,blobSha,files:[{path:ref.slice(1),operation:'delete'}]}});});
 await page.route(origin+'/functions/v1/cms-api/media-delete-publish',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});expect(r.request().postDataJSON()).toMatchObject({head,ref,markOwner:user.id,blobSha});writes++;committed=true;return r.fulfill({headers:cors,json:{state:'committed',job:'synthetic-d4-job',commit:'c'.repeat(40)}});});
 await page.goto('/');await login(page);await sidebar(page,'Mediathek').click();await page.getByRole('button',{name:/D4 Testfoto.jpg/}).click();
 await expect(page.getByRole('button',{name:'Löschung veröffentlichen',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Löschung prüfen',exact:true}).click();await expect(page.getByText('Löschung geprüft',{exact:true})).toBeVisible();expect(checks).toBe(1);expect(writes).toBe(0);
 await page.getByRole('button',{name:'Löschung veröffentlichen',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Medienlöschung bestätigen'});await expect(confirm).toContainText('D4 Testfoto.jpg');expect(writes).toBe(0);
 await confirm.getByRole('button',{name:'Abbrechen',exact:true}).click();expect(writes).toBe(0);
 await page.getByRole('button',{name:'Löschung veröffentlichen',exact:true}).click();
 await confirm.getByRole('button',{name:'Löschung jetzt veröffentlichen',exact:true}).click();await expect.poll(()=>writes).toBe(1);await expect(page.getByRole('button',{name:/D4 Testfoto.jpg/})).toHaveCount(0);
});

test('D.4 a foreign draft reviewer sees only scoped media previews, not the foreign private catalog',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['media.read','news.read','news.publish','news.publish_others']});
 const revision='b'.repeat(40),ref='cms-media:00000000-0000-0000-0000-000000000123',draft={id:'00000000-0000-0000-0000-000000000124',module:'news',object_key:'news:d4-preview',owner_id:'foreign',version:1,base_revision:revision,operation:'update',content:{title:'D4 Review',image:ref,image_alt:'D4 Bild',sections:[]}};
 const signed='https://cms-regression-test.supabase.co/storage/v1/object/sign/draft-media/mock.jpg?token=synthetic';let scopeReads=0;
 await page.route(origin+'/functions/v1/cms-api/media',r=>r.fulfill({headers:cors,json:{items:[]}}));
 await page.route(origin+'/functions/v1/cms-api/media-draft-preview?*',r=>{expect(new URL(r.request().url()).searchParams.get('draftId')).toBe(draft.id);scopeReads++;return r.fulfill({headers:cors,json:{items:[{ref,filename:'Fremdes Bild.jpg',mime_type:'image/jpeg',size_bytes:100,private:true,reviewOnly:true,preview:signed}]}});});
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>r.fulfill({headers:cors,json:{drafts:[draft]}}));
 await page.route(origin+'/functions/v1/cms-api/collection?*',r=>r.fulfill({headers:cors,json:{items:['d4-preview']}}));
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:revision,content:{title:'Live'},body:''}}));
 await page.route(signed,r=>r.fulfill({headers:cors,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO2kAAAAASUVORK5CYII=','base64')}));
 await page.goto('/');await login(page);await sidebar(page,'Entwürfe').click();await page.getByRole('button',{name:'Fremde (1)'}).click();await page.getByRole('button',{name:'Öffnen',exact:true}).click();
 await expect(page.locator('.canvas-website img[alt="D4 Bild"]')).toHaveAttribute('src',signed);expect(scopeReads).toBe(1);await expect(page.getByRole('button',{name:'Entwurf bearbeiten'})).toHaveCount(0);
 await sidebar(page,'Mediathek').click();await expect(page.getByText('Fremdes Bild.jpg')).toHaveCount(0);
});

test('gallery mark removes only the selected album association and saves it as a private draft',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['galleries.read','galleries.update','media.read','media.delete']});
 const ref='/assets/images/gallery/shared.jpg',other='/assets/images/gallery/other.jpg';
 const album={id:'one',title:'Testalbum',images:[ref,other],image_descriptions:[{src:ref,alt:'Gemeinsames Bild'}]};
 const shared={id:'two',title:'Zweites Album',images:[ref],image_descriptions:[]};
 let marked=false,saved:any=null;
 await page.route(origin+'/functions/v1/cms-api/media',r=>r.fulfill({headers:cors,json:{items:[{ref,filename:'Shared.jpg',mime_type:'image/jpeg',size_bytes:100,private:false,marked,markedByMe:marked},{ref:other,filename:'Other.jpg',mime_type:'image/jpeg',size_bytes:100,private:false}]}}));
 await page.route(origin+'/functions/v1/cms-api/media-mark',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});expect(r.request().postDataJSON()).toEqual({ref,mark:true});marked=true;return r.fulfill({headers:cors,json:{marked:true}});});
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content:{albums:[album,shared]},body:''}}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});if(r.request().method()==='POST'){const body=r.request().postDataJSON();expect(body.content.albums[0].images).toEqual([other]);expect(body.content.albums[0].image_descriptions).toEqual([]);expect(body.content.albums[1]).toEqual(shared);saved={id:'00000000-0000-0000-0000-000000000075',module:'galleries',object_key:'albums:single',owner_id:user.id,operation:'update',base_revision:body.baseRevision,version:1,content:body.content};return r.fulfill({headers:cors,json:{draft:saved}});}return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});});
 await page.goto('/');await login(page);await sidebar(page,'Galerien').click();
 await expectEditorActionsAbove(page,'Galerien','.gallery-workspace');
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();
 await page.locator('.album-card .album-open').filter({hasText:'Testalbum'}).click();
 await page.getByRole('checkbox',{name:'Shared.jpg auswählen'}).check();
 await page.getByRole('button',{name:'Aus Album entfernen & Löschung vormerken (1)',exact:true}).click();
 await expect.poll(()=>marked).toBe(true);
 await expect(page.getByText('1 Foto(s) aus diesem Album entfernt', {exact:false})).toBeVisible();
 await expect(page.getByRole('checkbox',{name:'Shared.jpg auswählen'})).toHaveCount(0);
 await page.getByRole('button',{name:'Entwurf speichern',exact:true}).click();await expect.poll(()=>saved?.version).toBe(1);
});

test('central deletion queue shows existing marks, rejects used files and publishes authorized deletions with history',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['media.read','media.delete','media.publish','media.publish_self','galleries.read']});
 const ref='/assets/images/gallery/unused.jpg',used='/assets/images/gallery/used.jpg',foreign='/assets/images/gallery/foreign.jpg',head='a'.repeat(40),blobSha='b'.repeat(40);let committed=false,checks=0,writes=0;
 const item=(ref:string,filename:string,canReleaseDeletion:boolean,markedByMe:boolean)=>({ref,filename,mime_type:'image/jpeg',size_bytes:100,private:false,marked:true,markedByMe,canReleaseDeletion});
 await page.route(origin+'/functions/v1/cms-api/media',r=>r.fulfill({headers:cors,json:{items:[...(committed?[]:[item(ref,'Ungenutzt.jpg',true,true)]),item(used,'Verwendet.jpg',true,true),item(foreign,'Fremd.jpg',false,false)]}}));
 await page.route(origin+'/functions/v1/cms-api/media-delete-preview',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});const body=r.request().postDataJSON();checks++;if(body.ref===used)return r.fulfill({status:409,headers:cors,json:{error:'Datei wird noch auf der Webseite verwendet: content/site/albums.json. Zuerst diese Inhalte ändern und veröffentlichen.'}});expect(body.ref).toBe(ref);return r.fulfill({headers:cors,json:{head,enabled:true,ref,markOwner:user.id,blobSha,files:[{path:ref.slice(1),operation:'delete'}]}});});
 await page.route(origin+'/functions/v1/cms-api/media-delete-publish',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});const {ref:path,head:h,blobSha:sha,markOwner}=r.request().postDataJSON();expect({path,h,sha,markOwner}).toEqual({path:ref,h:head,sha:blobSha,markOwner:user.id});writes++;committed=true;return r.fulfill({headers:cors,json:{state:'committed',job:'synthetic-deletion',commit:'c'.repeat(40)}});});
 await page.route(origin+'/functions/v1/cms-api/publications',r=>r.fulfill({headers:cors,json:{enabled:true,jobs:committed?[{id:'synthetic-deletion',state:'committed',commit_sha:'c'.repeat(40),created_at:'2026-12-20T10:00:00Z'}]:[]}}));
 await page.goto('/');await login(page);await sidebar(page,'Entwürfe').click();
 const queue=page.getByRole('region',{name:'Vorgemerkte Medienlöschungen'});
 await expect(queue.getByRole('heading')).toHaveText('Vorgemerkte Medienlöschungen (3)');
 const usedRow=queue.locator('article').filter({hasText:'Verwendet.jpg'}),unusedRow=queue.locator('article').filter({hasText:'Ungenutzt.jpg'}),foreignRow=queue.locator('article').filter({hasText:'Fremd.jpg'});
 await expect(foreignRow.getByText('Freigaberecht erforderlich')).toBeVisible();await expect(foreignRow.getByRole('button',{name:'Löschung prüfen',exact:true})).toHaveCount(0);
 await usedRow.getByRole('button',{name:'Löschung prüfen',exact:true}).click();
 await expect(usedRow.getByRole('alert')).toContainText('content/site/albums.json');await expect(usedRow.getByRole('button',{name:'Löschung veröffentlichen',exact:true})).toHaveCount(0);expect(writes).toBe(0);
 await unusedRow.getByRole('button',{name:'Löschung prüfen',exact:true}).click();await expect(unusedRow.getByText('Geprüft – freigabebereit')).toBeVisible();expect(checks).toBe(2);
 await unusedRow.getByRole('button',{name:'Löschung veröffentlichen',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Medienlöschung bestätigen'});await expect(confirm).toContainText('Ungenutzt.jpg');expect(writes).toBe(0);
 await confirm.getByRole('button',{name:'Löschung jetzt veröffentlichen',exact:true}).click();
 await expect.poll(()=>writes).toBe(1);await expect(queue.getByRole('heading')).toHaveText('Vorgemerkte Medienlöschungen (2)');
 await expect(page.getByText('Commit erstellt · Live-Stand offen',{exact:true})).toBeVisible();
});


test('UI-2 removes duplicate navigation, uses compact table columns and stacked URLs, places publication at right',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await mockAuth(page,{mustChange:false,permissions:['tables.read','tables.update','link-management.read','link-management.update']});
 const ref='a'.repeat(40),row={mannschaft:'TTF Laudenbach',siege:'1',unentschieden:'0',niederlagen:'0',spiele:'9:2',rang:'7'};
 const teams=Object.fromEntries(['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].map(t=>[t,{revision:ref,rows:t==='Herren1'?[row]:[]}]));
 const sources=[{team:'Herren1',schedule:'https://example.invalid/spielplan',table:'https://example.invalid/tabelle'}];
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>r.fulfill({headers:cors,json:{head:ref,teams}}));
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:ref,content:{sources},sourceSeeds:sources}}));
 await page.goto('/');await login(page);
 await expect(page.locator('.kpi-grid')).toBeVisible();
 await expect(page.locator('.dashboard-tile')).toHaveCount(0);
 await expect(page.locator('.sidebar-bottom .release-status')).toContainText('Live-Veröffentlichung gesperrt');
 await expect(page.locator('.cms-main .banner')).toHaveCount(0);
 await sidebar(page,'Tabellen').click();
 await expectEditorActionsAbove(page,'Tabellen','.workspace');
 await expect(page.locator('.sport-tables th')).toHaveText(['Rang','Mannschaft','Partien','S','U','N','Spiele','Differenz','Punkte']);
 await expect(page.locator('.sport-cell-rang .computed-value')).toHaveText('1');
 await expect(page.locator('.sport-cell-rang input')).toHaveCount(0);
 await expect(page.locator('.sport-col-siege')).toHaveCSS('width','43px');
 await sidebar(page,'Quellenlinks').click();
 await expectEditorActionsAbove(page,'Quellenlinks','.compact-editor');
 const schedule=page.getByRole('textbox',{name:'Herren1 schedule'}),table=page.getByRole('textbox',{name:'Herren1 table'});
 await expect(schedule).toHaveValue(sources[0].schedule);
 await expect(table).toHaveValue(sources[0].table);
 await expect(schedule).toBeDisabled();await expect(table).toBeDisabled();
 await expect(table).toHaveCSS('background-color','rgb(232, 237, 240)');
 const list=page.locator('.compact-editor .workspace-list');
 await expect(list.locator('.workspace-item')).toHaveCount(7);
 await list.getByRole('button',{name:/Herren 2/}).click();
 await expect(page.getByRole('textbox',{name:'Herren2 schedule'})).toBeDisabled();
 await list.getByRole('button',{name:/Herren 1/}).click();
 const a=await schedule.boundingBox(),b=await table.boundingBox();
 expect(a&&b&&b.y>a.y&&Math.abs(b.width-a.width)<2).toBeTruthy();
 const toolbar=page.locator('.sources-actions');
 const actionsBox=await toolbar.boundingBox(),workspaceBox=await page.locator('.compact-editor').boundingBox();
 expect(actionsBox&&workspaceBox&&actionsBox.y+actionsBox.height<=workspaceBox.y).toBeTruthy();
 await expect(toolbar.getByRole('button',{name:'Fehlende Quellenlinks übernehmen'})).toBeDisabled();
 await expect(toolbar.getByRole('button',{name:'Entwurf speichern'})).toBeDisabled();
 await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await expect(schedule).toBeEnabled();await expect(table).toBeEnabled();
 await expect(toolbar.getByRole('button',{name:'Fehlende Quellenlinks übernehmen'})).toBeEnabled();
 await table.fill('https://example.invalid/andere-tabelle');
 await expect(toolbar.getByRole('button',{name:'Entwurf speichern'})).toBeEnabled();
 await expect(toolbar.getByRole('button',{name:'Entwurf speichern'})).toHaveCSS('background-color','rgb(33, 103, 177)');
 await table.fill(sources[0].table);
 await sidebar(page,'Entwürfe').click();
 await expect(page.locator('.draft-review-release .publication-panel')).toBeVisible();
 const main=await page.locator('.draft-review-main').boundingBox(),release=await page.locator('.draft-review-release').boundingBox();
 expect(main&&release&&release.x>main.x+main.width).toBeTruthy();
 await page.setViewportSize({width:390,height:844});
 const narrowMain=await page.locator('.draft-review-main').boundingBox(),narrowRelease=await page.locator('.draft-review-release').boundingBox();
 expect(narrowMain&&narrowRelease&&narrowRelease.y>=narrowMain.y+narrowMain.height).toBeTruthy();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});


test('source links enter read mode without a dirty guard, retain edits across teams, and return to read mode after save',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['link-management.read','link-management.create']});
 const seeds=[{team:'Herren1',schedule:'https://example.invalid/spielplan',table:'https://example.invalid/tabelle',report:'https://example.invalid/legacy'},{team:'Herren2',schedule:'https://example.invalid/h2',table:''}];
 let saved:any=null,writes=0,dialogs=0,accept=false;
 page.on('dialog',async d=>{dialogs++;if(accept)await d.accept();else await d.dismiss();});
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:false,baseRevision:null,content:{sources:seeds},sourceSeeds:seeds}}));
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
  if(r.request().method()==='POST'){
   const body=r.request().postDataJSON();writes++;
   expect(body.operation).toBe('create');expect(body.baseRevision).toBeNull();expect(body.expectedVersion).toBe(0);
   expect(body.content.sources).toHaveLength(7);
   expect(body.content.sources[0]).toMatchObject({team:'Herren1',schedule:seeds[0].schedule,table:'https://example.invalid/changed',report:seeds[0].report});
   expect(body.content.sources[1]).toMatchObject({team:'Herren2',table:'https://example.invalid/h2-table'});
   // Simulate jsonb returning a different key order.
   const sources=body.content.sources.map((row:any)=>({table:row.table,report:row.report,team:row.team,schedule:row.schedule}));
   saved={id:'source-link-draft',module:'link-management',object_key:'sources:single',base_revision:null,version:1,owner_id:user.id,operation:'create',content:{sources}};
   return r.fulfill({headers:cors,json:{draft:saved}});
  }
  return r.fulfill({headers:cors,json:{drafts:saved?[saved]:[]}});
 });
 await page.goto('/');await login(page);await sidebar(page,'Quellenlinks').click();
 const table=page.getByRole('textbox',{name:'Herren1 table'});
 await expect(table).toHaveValue(seeds[0].table);await expect(table).toBeDisabled();
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();expect(dialogs).toBe(0);
 await sidebar(page,'Quellenlinks').click();await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 // Creating the missing file is allowed explicitly without requiring a fake edit.
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeEnabled();
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();expect(dialogs).toBe(0);
 await sidebar(page,'Quellenlinks').click();await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await table.fill('https://example.invalid/changed');
 await page.locator('.workspace-item').filter({hasText:'Herren 2'}).click();
 await page.getByRole('textbox',{name:'Herren2 table'}).fill('https://example.invalid/h2-table');
 await expect(page.locator('.workspace-item').filter({hasText:'Herren 1'})).toContainText('Ungespeichert');
 await sidebar(page,'Übersicht').click();
 await expect(page.getByRole('dialog')).toContainText('Herren 1');await expect(page.getByRole('dialog')).toContainText('Herren 2');await expect(page.getByRole('dialog')).toContainText('https://example.invalid/changed');await page.getByRole('button',{name:'Weiter bearbeiten'}).click();await expect(page.getByRole('heading',{name:'Quellenlinks',exact:true})).toBeVisible();
 await page.locator('.workspace-item').filter({hasText:'Herren 1'}).click();
 await expect(table).toHaveValue('https://example.invalid/changed');
 await page.getByRole('button',{name:'Entwurf speichern'}).click();
 await expect(page.getByText('Quellenentwurf gespeichert.',{exact:true})).toBeVisible();
 expect(writes).toBe(1);await expect(table).toBeDisabled();
 await expect(table).toHaveValue('https://example.invalid/changed');
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();expect(dialogs).toBe(0);
 await sidebar(page,'Quellenlinks').click();await expect(table).toHaveValue('https://example.invalid/changed');await expect(table).toBeDisabled();
 await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeDisabled();
 await table.fill('https://example.invalid/unsaved');
 await page.getByRole('button',{name:'Bearbeitung abbrechen'}).click();await expect(page.getByRole('dialog')).toContainText('https://example.invalid/unsaved');await page.getByRole('button',{name:'Änderungen verwerfen'}).click();
 await expect(table).toHaveValue('https://example.invalid/changed');await expect(table).toBeDisabled();expect(dialogs).toBe(0);
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();expect(dialogs).toBe(0);
});

test('source links reader can select teams but cannot edit or trigger the dirty guard',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['link-management.read']});
 const sources=[{team:'Herren1',schedule:'https://example.invalid/h1',table:''}];
 let dialogs=0;page.on('dialog',async d=>{dialogs++;await d.dismiss();});
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:false,baseRevision:null,content:{sources},sourceSeeds:sources}}));
 await page.goto('/');await login(page);await sidebar(page,'Quellenlinks').click();
 await expect(page.getByRole('button',{name:'Entwurf bearbeiten'})).toHaveCount(0);
 await expect(page.getByRole('textbox',{name:'Herren1 schedule'})).toBeDisabled();
 await page.locator('.workspace-item').filter({hasText:'Jugend 1'}).click();
 await expect(page.getByRole('textbox',{name:'Jugend1 table'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Entwurf speichern'})).toBeDisabled();
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();expect(dialogs).toBe(0);
});


test('UI-2.3 website text editor keeps subsection navigation and draft toolbar above the canvas',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await mockAuth(page,{mustChange:false,permissions:['pages.read','pages.update']});
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content:{intro:'Testtext',board:[]},body:''}}));
 await page.route(origin+'/functions/v1/cms-api/collection?*',r=>r.fulfill({headers:cors,json:{items:['beispiel']}}));
 await page.goto('/');await login(page);await sidebar(page,'Webseitentexte').click();
 await expectEditorActionsAbove(page,'Webseitentexte','.canvas-website');
 const header=page.locator('.editor-header'),nav=header.locator('.editor-section-navigation');
 await expect(nav.getByRole('button',{name:'Unser Verein',exact:true})).toHaveClass(/chosen/);
 await expect(header.locator('.editor-metadata')).toContainText('Basis: bbbbbbb');
 await expect(header.getByText('Lesemodus',{exact:true})).toBeVisible();
 await header.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await expect(header.getByText('Entwurfsmodus',{exact:true})).toBeVisible();
 await header.getByRole('button',{name:'Bearbeitung abbrechen'}).click();
 await expect(header.getByText('Lesemodus',{exact:true})).toBeVisible();
 const next=nav.getByRole('button').nth(1);
 await next.click();await expect(next).toHaveClass(/chosen/);
 await expectEditorActionsAbove(page,'Webseitentexte','.canvas-website');
 // At mobile widths both the metadata and the action controls wrap instead of overlapping.
 await page.setViewportSize({width:390,height:844});
 await expectEditorActionsAbove(page,'Webseitentexte','.canvas-website');
 await expect.poll(()=>header.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
});


test('Paket 2.5.1 dashboard shows seven compact desktop cards and highlights only actual warnings',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await mockAuth(page,{mustChange:false,permissions:['users.manage','roles.manage','results.read','ranking.read']});
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),teams:{Herren1:{rows:[]}}}}));
 await page.route(origin+'/functions/v1/cms-api/ranking-data',r=>r.fulfill({headers:cors,json:{ranking:{begegnungen:[{status:'fehlt'},{status:'fehlt'}]}}}));
 await page.route(origin+'/functions/v1/cms-api/administration',r=>r.fulfill({headers:cors,json:{profiles:[{active:true},{active:false}]}}));
 await page.route(origin+'/functions/v1/cms-api/publications',r=>r.fulfill({headers:cors,json:{enabled:true,jobs:[]}}));
 await page.goto('/');await login(page);
 const grid=page.locator('.kpi-grid'),cards=grid.locator('.kpi-card'),results=cards.filter({hasText:'Fehlende Ergebnisse'}),reports=cards.filter({hasText:'Offene Spielberichte'});
 await expect(cards).toHaveCount(7);
 await expect(results.locator('strong')).toHaveText('0');await expect(reports.locator('strong')).toHaveText('2');
 await expect(results).not.toHaveClass(/kpi-warning/);await expect(reports).toHaveClass(/kpi-warning/);
 await expect.poll(()=>cards.evaluateAll(els=>new Set(els.map(e=>Math.round(e.getBoundingClientRect().top))).size)).toBe(1);
 await expect.poll(()=>cards.first().evaluate(e=>e.getBoundingClientRect().height)).toBeLessThan(85);
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>grid.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
});

test('Spielerstamm column sorting works in read and edit mode without changing the saved roster',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['teams.read','teams.update']});
 const roster={version:1,sourceRevisions:{adult:'a'.repeat(40),youth:'b'.repeat(40)},teams:[{id:'herren1',name:'Herren 1',captain:'',captainId:null}],players:[
  {id:'a',firstName:'Zoe',lastName:'Meier',qttr:950,jes:true,teamId:'herren1'},
  {id:'b',firstName:'Anna',lastName:'Zorn',qttr:1200,inactive:true,teamId:'herren1'},
  {id:'c',firstName:'Ben',lastName:'Abel',qttr:null,teamId:null}
 ]};
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'c'.repeat(40),content:{},rosterSeed:roster,body:''}}));
 await page.goto('/');await login(page);await sidebar(page,'Mannschaften').click();await page.getByRole('button',{name:'Spielerstamm',exact:true}).click();
 const table=page.locator('.player-master-table');
 const order=()=>table.locator('tbody input[aria-label^="Vorname "]').evaluateAll(els=>els.map(e=>(e as HTMLInputElement).value).join(','));
 const check=async(label:string,first:string,second:string)=>{const button=table.getByRole('button',{name:label+' sortieren',exact:true});await button.click();await expect.poll(order).toBe(first);await button.click();await expect.poll(order).toBe(second);};
 await expect.poll(order).toBe('Ben,Zoe,Anna');await expect(table.getByRole('textbox',{name:'Vorname a'})).toBeDisabled();
 await check('Vorname','Anna,Ben,Zoe','Zoe,Ben,Anna');
 await check('Nachname','Ben,Zoe,Anna','Anna,Zoe,Ben');
 await check('QTTR','Anna,Zoe,Ben','Zoe,Anna,Ben');
 await check('JES','Zoe,Ben,Anna','Ben,Anna,Zoe');
 await check('Inaktiv','Anna,Ben,Zoe','Ben,Zoe,Anna');
 await expect(table.getByRole('columnheader',{name:/Inaktiv/})).toHaveAttribute('aria-sort','ascending');
 await page.getByRole('button',{name:'Entwurf bearbeiten',exact:true}).click();await expect(table.getByRole('textbox',{name:'Vorname a'})).toBeEnabled();
 await check('QTTR','Anna,Zoe,Ben','Zoe,Anna,Ben');await expect(page.getByRole('button',{name:'Entwurf speichern',exact:true})).toBeDisabled();
 await sidebar(page,'Übersicht').click();await expect(page.getByRole('heading',{name:'Übersicht',exact:true})).toBeVisible();await expect(page.getByRole('dialog')).not.toBeVisible();
});


test('publication uses a CMS confirmation dialog with checked drafts and never publishes on cancellation',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['news.read','news.publish','news.publish_self']});
 const head='a'.repeat(40);
 const drafts=['Erster Beitrag','Zweiter Beitrag'].map((title,i)=>({id:'draft-'+i,owner_id:user.id,module:'news',object_key:'news:beitrag-'+i,operation:'update',version:i+1,base_revision:head,content:{title},ready_for_publication:true,author_name:'Testkonto'}));
 let published=false,writes=0,checks=0,nativeDialogs=0;
 page.on('dialog',async d=>{nativeDialogs++;await d.dismiss();});
 await page.route(origin+'/functions/v1/cms-api/drafts',r=>r.fulfill({headers:cors,json:{drafts:published?[]:drafts}}));
 await page.route(origin+'/functions/v1/cms-api/draft-checks',r=>r.fulfill({headers:cors,json:{checks:drafts.map(d=>({id:d.id,version:d.version,status:'ready'}))}}));
 await page.route(origin+'/functions/v1/cms-api/publications',r=>r.fulfill({headers:cors,json:{enabled:true,jobs:[]}}));
 const expectedItems=drafts.map(d=>({id:d.id,version:d.version}));
 await page.route(origin+'/functions/v1/cms-api/preview-publication',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});expect(r.request().postDataJSON().items).toEqual(expectedItems);checks++;return r.fulfill({headers:cors,json:{enabled:true,head,files:[{path:'content/news/beitrag-0.json',operation:'update'},{path:'content/news/beitrag-1.json',operation:'update'}]}});});
 await page.route(origin+'/functions/v1/cms-api/publish',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});expect(r.request().postDataJSON()).toMatchObject({items:expectedItems,head});expect(r.request().postDataJSON().idempotencyKey).toBeTruthy();writes++;published=true;return r.fulfill({headers:cors,json:{state:'committed'}});});
 await page.goto('/');await login(page);await sidebar(page,'Entwürfe').click();
 const panel=page.locator('.publication-panel');await panel.getByRole('button',{name:'Alle auswählen (max. 20)',exact:true}).click();
 await panel.getByRole('button',{name:'Auswahl prüfen (2)',exact:true}).click();await expect(panel.getByRole('button',{name:'Auswahl veröffentlichen',exact:true})).toBeEnabled();expect(checks).toBe(1);
 const confirm=page.getByRole('dialog',{name:'Veröffentlichung bestätigen'});
 await panel.getByRole('button',{name:'Auswahl veröffentlichen',exact:true}).click();await expect(confirm).toContainText('Erster Beitrag');await expect(confirm).toContainText('Zweiter Beitrag');await expect(confirm).toContainText('2 Entwürfe · 2 betroffene Dateien');expect(writes).toBe(0);
 await confirm.getByRole('button',{name:'Abbrechen',exact:true}).click();await expect(confirm).not.toBeVisible();expect(writes).toBe(0);
 await panel.getByRole('button',{name:'Auswahl veröffentlichen',exact:true}).click();await page.keyboard.press('Escape');await expect(confirm).not.toBeVisible();expect(writes).toBe(0);
 await panel.getByRole('button',{name:'Auswahl veröffentlichen',exact:true}).click();await confirm.getByRole('button',{name:'Jetzt veröffentlichen',exact:true}).click();await expect.poll(()=>writes).toBe(1);
 await expect(panel.getByRole('status')).toContainText('GitHub-Commit erstellt');expect(nativeDialogs).toBe(0);
});

test('schedule calendar filters teams, merges derbies and preserves draft edits',async({page})=>{
 await mockAuth(page,{mustChange:false,permissions:['schedules.read','schedules.update']});
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
 const datum='12.'+today.slice(5,7)+'.'+today.slice(0,4);
 const row={datum,heim:'TTF Laudenbach',gast:'TSV Beispiel',ergebnis:null,uhrzeit:'18:30',spielort:'1'};
 const derby={...row,gast:'TTF Laudenbach II',uhrzeit:'14:30'};
 const teams=Object.fromEntries(['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].map(t=>[t,{revision:'b'.repeat(40),rows:t==='Herren1'?[row,derby]:t==='Herren2'?[derby]:[]}]));
 await page.route(origin+'/functions/v1/cms-api/sports?*',r=>r.fulfill({headers:cors,json:{head:'a'.repeat(40),teams}}));
 await page.goto('/');await login(page);await sidebar(page,'Spielpläne').click();
 await page.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 const time=page.locator('.sport-schedules tbody tr').first().getByRole('textbox',{name:/Uhrzeit/});
 await time.fill('19:30');
 const calendar=page.getByRole('button',{name:'Kalender',exact:true});
 await calendar.click();
 const games=page.locator('.fixture-event');
 await expect(games).toHaveCount(2);
 await expect(games.first()).toContainText('Intern');
 await expect(games.last()).toContainText('19:30');
 await page.getByLabel('Nächster Monat').click();
 await expect(games).toHaveCount(0);
 await page.getByRole('button',{name:'Heute',exact:true}).click();
 await page.getByLabel('Mannschaft im Kalender').selectOption('Herren2');
 await expect(games).toHaveCount(1);
 await page.setViewportSize({width:390,height:844});
 await expect(games.first()).toBeVisible();
 await expect(page.locator('.fixture-weekday').first()).toBeHidden();
 await games.first().click();
 await expect(page.locator('.calendar-selection')).toContainText('TTF Laudenbach II');
 await calendar.click();
 await page.getByLabel('Mannschaft im Kalender').selectOption('');
 await games.last().click();
 await expect(time).toHaveValue('19:30');
});

test('Mitgliedschaft zeigt Beitragskarten und aktualisiert die Vorschau aus dem Entwurf',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await mockAuth(page,{mustChange:false,permissions:['pages.read','pages.update']});
 const content={intro:'Förderung der Vereinsarbeit',fees:[{category:'Erwachsene',note:'(Aktiv)',amount:30},{category:'Familienbeitrag',amount:25}]};
 await page.route(origin+'/functions/v1/cms-api/content?*',r=>r.fulfill({headers:cors,json:{exists:true,baseRevision:'b'.repeat(40),content,body:''}}));
 await page.goto('/');await login(page);await sidebar(page,'Webseitentexte').click();
 const header=page.locator('.editor-header');
 await header.locator('.editor-section-navigation').getByRole('button',{name:'Vereinsmitgliedschaft',exact:true}).click();
 const fees=page.locator('.member-page .fee');
 await expect(fees).toHaveCount(2);
 await expect(fees.first()).toContainText('Aktive Mitgliedschaft');
 await expect(fees.last()).toContainText('Familien');
 await expect(page.locator('.member-actions a')).toHaveCount(3);
 await header.getByRole('button',{name:'Entwurf bearbeiten'}).click();
 await page.locator('.canvas-website input[type="number"]').first().fill('32');
 await expect(fees.first().locator('strong')).toHaveText('32 €');
});
