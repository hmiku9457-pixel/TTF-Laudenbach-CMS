# Teststrategie – v1.0.0

## Automatisch (CMS CI)
- Node 22, `npm ci`, `npm test`: Screenshot-/OCR- und Ranglistenparser, 47 Node-Fachtests (Schema/Roundtrip, Rollen, Versionen, Sportlogik, GitHub-App, Medien, Publikation, Spielerstamm).
- `npm run build`: TypeScript und Vite. CI baut ohne Produktionsschlüssel eine isolierte Demo.
- Playwright/Chromium: Browserregression für Demo und synthetische Auth-/Session-Antworten (keine echten Konten).
- PostgreSQL 16 Testcontainer: alle Migrationen und SQL-Verträge für Rechte, Versionen, Account-Lifecycle, Paket F sowie Medienentfernung/-publikation. Keine Änderungen am produktiven Projekt durch die Tests.

## CMS Pages
Build mit öffentlicher Supabase-Projekt-URL und Publishable Key, Entry-Point und exakte Commit-Kennung prüfen. Nach Deployment müssen Live-HTML, build-info.json und JavaScript-Bundle den erwarteten Commit zeigen.

## Wiederkehrende fachliche Stichproben
- Login, Rollen, Lese-/Bearbeitungs-/Freigaberechte, Passwortwechsel, deaktivierte Konten und Logout.
- Entwurf speichern/verwerfen, Freigabe mit zweitem Benutzer, Konflikte, Einzel- und Sammelvorschau, Live-Status. Nur tatsächlich benötigte Vereinsänderungen produktiv veröffentlichen.
- News inkl. Enddatum, Galerien/Upload/Vormerkung und Löschung, Seiten, Links und Navigation.
- Mannschaftsmeldungen, JES, inaktive Spieler, Spieler-OCR und Sortierung; Ergebnisse, Tabellen, Spielpläne, Quellenlinks und Ewige Rangliste; OCR-Korrektur und richtige Teamzuordnung. Bei OCR nie ungeprüft übernehmen.
- Desktop und mobile Grundfunktion, Änderungsschutz und Statusdialoge.
- Supabase Advisor und Grants prüfen, npm audit wiederholen. Keine externe Penetrationsprüfung.

Die produktive fachliche Erst- und Sammelveröffentlichung wurde am 19.12.2026 vom Administrator bestätigt. Galerie- und UI-Nachbesserungen wurden am 20.12.2026 getestet. Details/chronologischer Verlauf in [progress.md](progress.md).
