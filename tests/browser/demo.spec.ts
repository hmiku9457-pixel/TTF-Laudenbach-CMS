import {test,expect} from '@playwright/test';
test('news save/publish and persist',async({page})=>{
 await page.goto('/');await expect(page.getByText('Supabase ist noch nicht konfiguriert.',{exact:false})).toBeVisible();await page.getByRole('link',{name:'Lokale Demo öffnen'}).click();
 await page.locator('nav').getByRole('button',{name:'News',exact:true}).click();
 await page.getByRole('button',{name:'Entwurf speichern',exact:true}).click();
 await expect(page.getByText('Lokal als Demo-Entwurf gespeichert.')).toBeVisible();
 await page.getByRole('button',{name:'Demo veröffentlichen'}).click();
 await expect(page.getByText('Nur Demo-Veröffentlichung – kein GitHub-Schreibzugriff.')).toBeVisible();
 await page.reload();await page.locator('nav').getByRole('button',{name:'Veröffentlichungen'}).click();await expect(page.getByText('Nur Demo – nicht live',{exact:false})).toBeVisible();
});
test('roles can be created and customized',async({page})=>{
 await page.goto('/#demo');await page.locator('nav').getByRole('button',{name:'Benutzer & Rollen'}).click();
 await page.getByPlaceholder('Neue Rolle').fill('Testrolle');await page.getByRole('button',{name:'Rolle anlegen'}).click();
 await page.getByRole('checkbox',{name:'news update'}).check();await expect(page.getByRole('checkbox',{name:'news read'})).toBeChecked();
 await page.reload();await page.locator('nav').getByRole('button',{name:'Benutzer & Rollen'}).click();await page.getByLabel('Rolle',{exact:true}).selectOption({label:'Testrolle'});await expect(page.getByRole('checkbox',{name:'news update'})).toBeChecked();
});
test('media local upload and removal',async({page})=>{
 await page.goto('/#demo');await page.locator('nav').getByRole('button',{name:'Medienverwaltung'}).click();
 await page.locator('input[type=file]').setInputFiles({name:'demo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64')});
 await expect(page.getByText('1 Dateien gespeichert.',{exact:false})).toBeVisible();await expect(page.getByRole('img',{name:'demo.png'})).toBeVisible();
 page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Entfernen',exact:true}).click();await expect(page.getByRole('img',{name:'demo.png'})).toHaveCount(0);
});
test('sports OCR text can be recognized and staged',async({page})=>{
 await page.goto('/#demo');await page.locator('nav').getByRole('button',{name:'Screenshot-Import'}).click();
 await page.getByRole('button',{name:'Beispiel einfügen'}).click();await page.getByRole('button',{name:'Daten erkennen'}).click();
 await page.getByRole('checkbox',{name:'Testdaten geprüft'}).check();await page.getByRole('button',{name:'Demo-Entwurf vormerken'}).click();await expect(page.getByText('Lokal als Demo-Entwurf vorgemerkt.')).toBeVisible();
});
