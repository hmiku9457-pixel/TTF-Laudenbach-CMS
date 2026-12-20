# TTF Laudenbach – Content Management System

## Version 1.0.0

Eigenständiges, produktives Redaktionssystem für die statische Vereinswebsite: https://cms.ttf-laudenbach.de/. Die öffentliche Website bleibt unter https://www.ttf-laudenbach.de/.

Das CMS verwaltet News, Seiteninhalte, Navigation, Links, Galerien und Medien, Mannschaften und Spielerstamm, Ergebnisse, Tabellen, Spielpläne, Ewige Rangliste und Quellenlinks. OCR hilft bei der Datenerfassung; erkannte Änderungen werden vor der Übernahme geprüft. Supabase verwaltet private, versionierte Entwürfe, Authentifizierung, Rollen, Audit und Veröffentlichungen. GitHub bleibt Quelle veröffentlichter Inhalte. Speichern und Veröffentlichen bleiben getrennt; Freigaberechte bestimmen das Vier-Augen-Prinzip. Die lokale Demo verwendet ausschließlich synthetische Daten.

## Lokal starten
Node 22:
```sh
npm ci
npm test
npm run dev
```
Browser: Startseite öffnen und „Lokale Demo“ wählen, oder #demo anhängen. Für einen isolierten Build und Auth-Tests siehe [Teststrategie](docs/testing.md).

## Dokumentation
- [Redaktionshandbuch](docs/redaktion.md) – Arbeiten mit dem CMS
- [Administration und Betrieb](docs/administration.md) – Benutzer, Rollen, Freigabe und Fehlerbehandlung
- [Wartung und Übergabe](docs/maintenance.md) – Sicherheitsprüfung, Sicherung, Wiederherstellung und bekannte Grenzen
- [Architektur](docs/architecture.md) – technische Entscheidungen
- [Einrichtung](docs/setup.md) – Infrastruktur und Wiederaufbau
- [API-Vertrag](docs/api.md) – Schnittstellen
- [Teststrategie](docs/testing.md) – automatische und manuelle Prüfungen
- [Entwicklungsverlauf](docs/progress.md) – Pakete und Historie
- [Release 1.0.0](docs/release-1.0.0.md) – Funktionsumfang und Abnahme
- [Bestandsaufnahme](docs/inventory.md) – historische Migrationsgrundlage
- `supabase/migrations/` – versionierte Datenbankmigrationen

Keine Zugangsdaten in Git, Dokumentation oder VITE_-Variablen ablegen. Ein CMS-Deployment ändert keine öffentlichen Vereinsinhalte.
