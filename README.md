# TTF Laudenbach CMS
Eigenständiges Redaktionssystem für die statische Vereinswebsite. Ziel: funktionale Migration von Pages CMS, danach gesonderter UI-Overhaul. GitHub bleibt Quelle veröffentlichter Inhalte, Supabase verwaltet private Entwürfe, Auth und Rollen.
## v0.4.0 – Betriebs- und Abnahmekandidat (Paket F)
Eigenes CMS mit produktiver Authentifizierung und privaten, versionierten Entwürfen, Benutzer-/Rollenverwaltung, Redaktions- und Sportdateneditoren, OCR-Korrektur, Freigabeprüfung, Audit und Betriebsstatus. GitHub Pages stellt das CMS bereit; die Live-Schreibfunktion zur Vereinswebseite bleibt bis zur kontrollierten fachlichen Abnahme deaktiviert. Die lokale Demo verwendet ausschließlich synthetische Daten. Paket D (Medien/Galerien, Rich-Text und weiterführendes UI) bleibt offen. Zieladresse: https://cms.ttf-laudenbach.de/.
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
- docs/redaktion.md – Redaktionshandbuch
- docs/administration.md – Rollen, Betrieb und kontrollierte Testveröffentlichung
- docs/api.md – API-Vertrag
- docs/testing.md – Abnahme
- supabase/migrations/ – versionierte Datenbankmigrationen (Frankfurt; bereits angewendet)
