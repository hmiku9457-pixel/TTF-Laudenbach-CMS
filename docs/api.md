# API-Vertrag (Entwurf)
Alle Clientoperationen authentifiziert, aktive Profile und Rechte in DB prüfen; standardmäßig verweigern. Keine Client-Übermittlung von GitHub-Token oder beliebigen Dateipfaden. 
GET /me -> profile, permissions. GET /drafts -> erlaubte Entwürfe. POST /drafts -> module, objectKey, content, baseRevision, expectedVersion. Rückgabe Entwurf mit Version; bei Konflikt HTTP 409. DELETE /drafts/:id -> Berechtigungsprüfung.
POST /publications -> Entwurf-ID, Version, idempotencyKey, optional scheduleAt. Server bestimmt Pfade aus Schema, prüft Recht & Basisrevision, speichert unveränderlichen Snapshot. Worker prüft erneut Profil & Rechte, lädt Assets, erstellt atomaren Commit (non-force), verfolgt Folge-Workflows und Live-Commit. Bei unklarer Antwort erst abgleichen statt wiederholen. Keine Veröffentlichung implementieren, bevor GitHub App und Test-Repository vorhanden sind.
Mannschafts-Scopes später separat in Rechteprüfung; unscoped und scoped nicht verwechseln. Keine ungeprüften OCR-Ergebnisse veröffentlichen. Audit serverseitig.

## Implementierungsstand
Dateiformat-Adapter und Dry-Run-Planung in src/services/content-contract.mjs, serverseitiger GitHub-App-Adapter in supabase/functions/_shared/github-app.mjs (standardmäßig Schreibzugriff deaktiviert, nur Mock-Tests). Keine aktive Veröffentlichungs-API. Adapter akzeptiert nur explizite Inhalts- und Importpfade; Medien, Workflow-Orchestrierung und tatsächliche Integration folgen.


## Benutzerverwaltung (Paket B)
- GET /administration: aktuelle Verwaltungsrevision, Profile, Rollen, Berechtigungen und minimal erforderliche Auth-Kontodaten; geschützte Administratorrolle erforderlich.
- POST /account-create: email, displayName, roleIds, emailConfirmed (manuelle Identitätsprüfung), expectedRevision. Temporäres Passwort einmalig in No-Store-Antwort. Auth-API und Profil-RPC sind getrennte Schritte; bei Teilfehler bleibt ein angelegtes Profil ohne Freischaltung gesperrt.
- POST /password-reset: userId, expectedRevision; nur andere Konten durch geschützte Administratorrolle. Temporäres Passwort einmalig, Login erzwingt Änderung.
- POST /change-password: currentPassword, newPassword (12 Zeichen bis 72 UTF-8-Bytes), nur eigenes aktives Konto. Server prüft aktuelles Passwort und beendet alte CMS-Sitzungen; erneuter Login erforderlich.
- Alle CMS-Aufrufe prüfen nach Auth zusätzlich die Existenz/Erstellungszeit der Session gegen das Profil. Während Passwortänderung kein Zugriff auf redaktionelle Funktionen; bei Teilfehler bleibt Passwortwechsel erforderlich. Keine Passwörter im Audit oder CMS-Datenbank. Keine direkte Browser-Berechtigung auf CMS-RPCs, keine Service-Secrets im Frontend.
