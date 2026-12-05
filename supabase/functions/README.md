# Edge Functions (Vorbereitung)
cms-api: GET /me, GET /drafts, POST /drafts, POST /discard-draft. Auth-Token wird über Supabase Auth geprüft, aktuelles aktives Profil aus DB gelesen. Service-only RPCs prüfen Rechte, logische Objektschlüssel, Version und speichern Audit in derselben Transaktion. Keine produktive Publikation. 
Bei Verwendung neuer Publishable Keys Gateway JWT-Einstellungen anhand aktueller Docs prüfen; eigene Prüfung niemals entfernen. CORS auf lokale und geplante CMS-Origin begrenzt; Origin ist keine Autorisierung.
Weitere Funktionen: Medien, Benutzerverwaltung, GitHub App, Veröffentlichung, Scheduler und Audit-Lesezugriff folgen nach Integrationstest. Kein Deployment ausgeführt. 

GET /content und GET /collection lesen nach serverseitiger Modulrechteprüfung ausschließlich freigegebene Inhaltsdateien über Read-only GitHub App. Secrets CMS_GITHUB_APP_ID, CMS_GITHUB_INSTALLATION_ID, CMS_GITHUB_PRIVATE_KEY nur im neuen Supabase-Projekt setzen. Keine produktive Publikation. Deno npm-Imports und Edge-Laufzeit noch zu prüfen.
