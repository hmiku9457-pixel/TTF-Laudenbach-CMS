# API-Vertrag (Entwurf)
Alle Clientoperationen authentifiziert, aktive Profile und Rechte in DB prüfen; standardmäßig verweigern. Keine Client-Übermittlung von GitHub-Token oder beliebigen Dateipfaden. 
GET /me -> profile, permissions. GET /drafts -> erlaubte Entwürfe. POST /drafts -> module, objectKey, content, baseRevision, expectedVersion. Rückgabe Entwurf mit Version; bei Konflikt HTTP 409. DELETE /drafts/:id -> Berechtigungsprüfung.
POST /publications -> Entwurf-ID, Version, idempotencyKey, optional scheduleAt. Server bestimmt Pfade aus Schema, prüft Recht & Basisrevision, speichert unveränderlichen Snapshot. Worker prüft erneut Profil & Rechte, lädt Assets, erstellt atomaren Commit (non-force), verfolgt Folge-Workflows und Live-Commit. Bei unklarer Antwort erst abgleichen statt wiederholen. Keine Veröffentlichung implementieren, bevor GitHub App und Test-Repository vorhanden sind.
Mannschafts-Scopes später separat in Rechteprüfung; unscoped und scoped nicht verwechseln. Keine ungeprüften OCR-Ergebnisse veröffentlichen. Audit serverseitig.

## Implementierungsstand
Dateiformat-Adapter und Dry-Run-Planung in src/services/content-contract.mjs, serverseitiger GitHub-App-Adapter in supabase/functions/_shared/github-app.mjs (standardmäßig Schreibzugriff deaktiviert, nur Mock-Tests). Keine aktive Veröffentlichungs-API. Adapter akzeptiert nur explizite Inhalts- und Importpfade; Medien, Workflow-Orchestrierung und tatsächliche Integration folgen.
