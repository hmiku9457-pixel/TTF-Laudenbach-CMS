# Edge Functions (Vorbereitung)
cms-api: nur GET /me. Auth-Token wird über Supabase Auth geprüft, aktuelles aktives Profil aus DB gelesen, Rechte über service-only RPC. Kein produktiver Schreibzugriff.
Bei Verwendung neuer Publishable Keys Gateway JWT-Einstellungen anhand aktueller Docs prüfen; eigene Prüfung niemals entfernen. CORS auf lokale und geplante CMS-Origin begrenzt; Origin ist keine Autorisierung.
Weitere Funktionen: Entwurf-CRUD, Media, Benutzerverwaltung, GitHub App, Veröffentlichung, Scheduler und Audit folgen nach Integrationstest. Kein Deployment ausgeführt.
