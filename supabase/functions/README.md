# Edge Functions (Vorbereitung)
cms-api: GET /me, GET /drafts, POST /drafts, POST /discard-draft. Auth-Token wird über Supabase Auth geprüft, aktuelles aktives Profil aus DB gelesen. Service-only RPCs prüfen Rechte, logische Objektschlüssel, Version und speichern Audit in derselben Transaktion. Keine produktive Publikation. 
Bei Verwendung neuer Publishable Keys Gateway JWT-Einstellungen anhand aktueller Docs prüfen; eigene Prüfung niemals entfernen. CORS auf lokale und geplante CMS-Origin begrenzt; Origin ist keine Autorisierung.
Weitere Funktionen: Medien, Benutzerverwaltung, GitHub App, Veröffentlichung, Scheduler und Audit-Lesezugriff folgen nach Integrationstest. Kein Deployment ausgeführt. 
