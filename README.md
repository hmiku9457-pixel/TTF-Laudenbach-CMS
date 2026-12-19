# TTF Laudenbach CMS
Eigenständiges Redaktionssystem für die statische Vereinswebsite. Ziel: funktionale Migration von Pages CMS, danach gesonderter UI-Overhaul. GitHub bleibt Quelle veröffentlichter Inhalte, Supabase verwaltet private Entwürfe, Auth und Rollen.
## v0.3.0 – Entwicklungsstand
Lokale Demo mit synthetischen Daten: Formulare aus Originalschema, Entwürfe, simulierte Publikationen, Tests der bestehenden Sportparser. **Keine Verbindung zur produktiven Vereinswebsite für Schreiboperationen.** Lokale Medienbibliothek, Rollen-Demo und Browser-OCR hinzugefügt. OCR-Abgleich ausschließlich gegen synthetische Daten. Markdown-Werkzeuge und Vorschau vorhanden, kein vollständiger Rich-Text-WYSIWYG; keine produktive Publikation. Dateiformat-Adapter und Dry-Run-Planung für GitHub vorbereitet. GitHub Pages, Supabase-Auth (E-Mail/Passwort), Benutzer- und Rollenverwaltung sowie Passwortreset sind eingerichtet und getestet. Die GitHub-Anbindung für Inhaltszugriff und Veröffentlichung erfolgt separat; kein GitHub-Konto für CMS-Benutzer erforderlich.
## Lokal starten
Node 22:
```sh
npm ci
npm test
npm run dev
```
Browser: Startseite öffnen und „Lokale Demo“ wählen, oder #demo anhängen.
## Dokumentation
- docs/architecture.md – Beschlüsse
- docs/inventory.md – Bestand
- docs/progress.md – Entwicklungsplan
- docs/setup.md – Infrastruktur
- docs/api.md – API-Vertrag
- docs/testing.md – Abnahme
- supabase/migrations/ – versionierte Datenbankmigrationen (Frankfurt; bereits angewendet)
