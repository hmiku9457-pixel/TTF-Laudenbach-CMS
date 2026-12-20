# API-Vertrag (v1.0.0)
Alle Clientoperationen authentifiziert, aktive Profile und Rechte in DB prüfen; standardmäßig verweigern. Keine Client-Übermittlung von GitHub-Token oder beliebigen Dateipfaden. 
GET /me -> profile, permissions. GET /drafts -> erlaubte Entwürfe. POST /drafts -> module, objectKey, content, baseRevision, expectedVersion. Rückgabe Entwurf mit Version; bei Konflikt HTTP 409. POST /discard-draft -> Berechtigungsprüfung.
POST /preview-publication und /publish -> Entwurf-IDs und Versionen; beim Publish zusätzlich geprüfter head und idempotencyKey. Server bestimmt Pfade aus Schema, prüft Recht & Basisrevision, speichert unveränderlichen Snapshot. Worker prüft erneut Profil & Rechte, lädt Assets, erstellt atomaren Commit (non-force), verfolgt Folge-Workflows und Live-Commit. Bei unklarer Antwort erst abgleichen statt wiederholen. Produktive Veröffentlichung über den serverseitigen Live-Schalter, seit kontrollierter Abnahme aktiv.
Mannschafts-Scopes später separat in Rechteprüfung; unscoped und scoped nicht verwechseln. Keine ungeprüften OCR-Ergebnisse veröffentlichen. Audit serverseitig.

## Implementierungsstand
Dateiformat-Adapter und Dry-Run-Planung in src/services/content-contract.mjs, serverseitiger GitHub-App-Adapter in supabase/functions/_shared/github-app.mjs (standardmäßig Schreibzugriff deaktiviert, nur Mock-Tests). Veröffentlichungs-API implementiert; nach Abnahme freigegeben. Adapter akzeptiert nur explizite Inhalts- und Importpfade; Medienfreigabe und Statusabgleich sind implementiert; bestehende Website-Workflows laufen auf GitHub.


## Benutzerverwaltung (Paket B)
- GET /administration: aktuelle Verwaltungsrevision, Profile, Rollen, Berechtigungen und minimal erforderliche Auth-Kontodaten; geschützte Administratorrolle erforderlich.
- POST /account-create: email, displayName, roleIds, emailConfirmed (manuelle Identitätsprüfung), expectedRevision. Temporäres Passwort einmalig in No-Store-Antwort. Auth-API und Profil-RPC sind getrennte Schritte; bei Teilfehler bleibt ein angelegtes Profil ohne Freischaltung gesperrt.
- POST /password-reset: userId, expectedRevision; nur andere Konten durch geschützte Administratorrolle. Temporäres Passwort einmalig, Login erzwingt Änderung.
- POST /change-password: currentPassword, newPassword (12 Zeichen bis 72 UTF-8-Bytes), nur eigenes aktives Konto. Server prüft aktuelles Passwort und beendet alte CMS-Sitzungen; erneuter Login erforderlich.
- Alle CMS-Aufrufe prüfen nach Auth zusätzlich die Existenz/Erstellungszeit der Session gegen das Profil. Während Passwortänderung kein Zugriff auf redaktionelle Funktionen; bei Teilfehler bleibt Passwortwechsel erforderlich. Keine Passwörter im Audit oder CMS-Datenbank. Keine direkte Browser-Berechtigung auf CMS-RPCs, keine Service-Secrets im Frontend.

## Betriebsstatus und Freigabe (Paket F)
- GET /audit?group=all|draft|publication|administration|import&before=<id>: audit.read, 50 Metadaten-Ereignisse mit Cursor und Autoren-/Objektbezug. Service-RPC prüft Recht nochmals. Keine Inhaltssnapshots oder Passwörter.
- GET /operations: berechtigungsabhängige GitHub-Dateizeitpunkte, bekannte Import-Workflow-Läufe und (bei publications.read/audit.read) Website-Deployment. Nicht verfügbare Daten explizit kennzeichnen.
- GET /publications: eigener/globaler Verlauf, beobachtete Live-Commit-Bestätigung (identisch oder nachweislich abstammend) dauerhaft speichern, letzte bestätigte Veröffentlichung und beobachteter Deploymentstatus.
- POST /drafts: optional importSource=screenshot-text für geprüfte Sport-/Ranglisten-Importe; erfolgreicher Draft-Save und Importaudit atomar.
- Freigabe benötigt Modul-Leserecht, .publish und .publish_self (eigene) bzw. .publish_others (fremde), geprüft in Edge und Transaktion.

## Paket D.4 – Medienfreigabe
- GET /media-draft-preview?draftId=<id>: `media.read` und sichtbarer Entwurf gemäß `cms_list_drafts`; ausschließlich die referenzierten Uploads des Autors, temporäre signierte URLs (15 Minuten), kein Zugriff auf den fremden Privatbestand.
- POST /draft-checks und /draft-ready: private Medien werden anhand stabiler IDs, Status, Besitzer, erlaubtem Zielpfad, Typ und Dateigröße überprüft. Freigabeberechtigte benötigen zusätzlich `media.read`, `media.publish` und `media.publish_self` bzw. `media.publish_others`. Veröffentlichungen lösen Referenzen im strukturierten Inhalt und Markdown auf; Binärdateien und Inhalte bilden einen atomaren nicht-forcierten Git-Commit. Pro Auftrag höchstens 30 Medien bzw. 30 MiB, Einzelupload höchstens 15 MiB. Bereits vorhandene identische Git-Blobs werden wiederverwendet; abweichende Revisionen blockieren. Private Dateien erst nach bestätigtem Commit und ohne weitere Entwurfsreferenzen aus Storage entfernen; fehlgeschlagene Storage-Bereinigung beim Mediathek-Aufruf erneut versuchen.
- POST /media-delete-preview: ref; gesonderte Prüfung des vorgemerkten Git-Blobs, der bekannten Repository-Quellen und aller gespeicherten Entwürfe. Erfordert `media.delete` plus Leserecht und passende Medienfreigabe. Unvollständige Prüfung blockiert. Git-Basis, Vormerkungsautor und Blob-Revision werden zurückgegeben.
- POST /media-delete-publish: ref, head, markOwner, blobSha, idempotencyKey. Erneute Verwendungs- und Versionsprüfung, globaler Live-Schalter, transaktionale Löschreservierung und bestehender Single-Writer. Neue Entwurfsreferenzen auf reservierte/entfernte Pfade blockiert. Bei Konflikt/Fehler bleibt Vormerkung bestehen; bei unklarem Git-Status nicht erneut ausführen. Öffentliche Löschung betrifft aktuellen Git-Stand und folgendes Deployment, nicht historische Git-Objekte, externe Kopien oder Browsercaches.
