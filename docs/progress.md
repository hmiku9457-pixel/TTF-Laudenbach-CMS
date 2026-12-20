# Entwicklungsplan
Status: Fortschritt anhand nachweisbarer Funktionen und Tests; Paket A und B.1–B.4 abgenommen. Historische Zwischenstände bleiben zur Nachvollziehbarkeit erhalten.
## Phase 0
- [x] 0A–0D Konzept, Entscheidungen, Repository, Zugriff
- [x] 0E Dokumentation
- [x] 0F Bestandsaufnahme (Schema, Importer, Workflowverträge; siehe inventory.md)
- [x] 0G Supabase-Projekt verbinden (separater Account, Frankfurt)
- [x] 0H Schnittstellenentwurf
- [x] 0I Teststrategie
## Phase 1
- [x] 1A React/Vite, Pages, CI, Versionsanzeige (Build/Deployment)
- [ ] 1B DB, Storage, Migrationen (Projekt erforderlich)
- [x] 1C Auth, Konten, Passwortwechsel (E-Mail/Passwort)
- [ ] 1D Benutzer, Rollen, RLS
- [ ] 1E GitHub App, Lese-/Schreib-API
- [ ] 1F Veröffentlichungsaufträge, Konflikte, Workflow-Status
- [ ] 1G generischer Formularrenderer
- [ ] 1H Medienverwaltung
- [ ] 1I News
- [ ] 1J Galerien
- [ ] 1K Navigation
- [ ] 1L Seiten, Layouts, Unterseiten
- [ ] 1M öffentliche Links
- [ ] 1N Mannschaften
- [ ] 1O Screenshot-Import
- [ ] 1P Ewige Rangliste
- [ ] 1Q Link Management
- [ ] 1R automatischer Import / Konflikte
- [ ] 1S Dashboard, Audit, Systemstatus
- [ ] 1T Gesamttest
- [ ] 1U produktive Domain
- [ ] 1V Ablösung Pages CMS und öffentlicher Redaktionsseiten

## Entwicklungsstand v0.1.0
- React-Grundstruktur und Demo implementiert; CI und TypeScript/Vite-Build erfolgreich; Pages muss unter Repository Settings aktiviert werden.
- Originalschema und Parser übernommen. Generische Feldtypen, sortierbare Listen/Blöcke, lokale Entwürfe und simulierte Publikationen.
- Sportparser-Demo verarbeitet manuell eingegebenen OCR-Text mit synthetischen Daten; echter Upload und Produktionsdaten fehlen.
- SQL-Entwurf und Edge Function /me und vorbereitete Entwurf-CRUD-RPCs vorbereitet, nicht deployed; echte RLS-, Auth- und Sicherheitstests ausstehend.
- Erste CI: npm test erfolgreich, TypeScript-Nullprüfungen korrigiert; zweiter CI-Lauf erfolgreich.

## v0.2.0 (in Entwicklung)
- Browser-OCR mit lokal ausgeliefertem Worker/Core, Medienbibliothek (IndexedDB), individuelle Demo-Rollen und Quellenübersicht.
- Browser-Interaktion und OCR-Modelldownload müssen noch manuell getestet werden. Kein produktiver Datenzugriff.

## v0.3.0 (in Entwicklung)
- Markdown-Werkzeuge, sichere Vorschau, Dateiformat-Roundtrip, Pfad-Allowlist und Dry-Run-Konfliktplanung; Browser-Smoketests hinzugefügt.

- v0.3.0: npm test und Build erfolgreich; Browserinstallation auf ubuntu-latest (26.04) nicht unterstützt. Runner auf Ubuntu 24.04 fixiert, Lockfile aus erfolgreichem Install übernommen. Browser-Retest folgt im CI.

- GitHub-App-Adapter (JWT, Installationstoken, Read, nicht-forcierte atomare Commitplanung und unklarer Ausgang) mit HTTP-Mocks hinzugefügt. Nicht produktiv verbunden.
- SQL-Vertragstest mit isoliertem PostgreSQL und nachgebildeten Auth-/Storage-Basistabellen hinzugefügt; ersetzt keine Supabase-Integrationstests.

- Geschützte Redaktionsoberfläche für bestehende JSON-/Markdown-Quellen vorbereitet. GitHub-Lesepfade und Entwurfs-API verbunden; echte Anmeldung und Repository-Zugriff erfordern Supabase/GitHub-App. Produktiver Upload, Publish, Team-Scopes und Sportimport-UI noch nicht angebunden.

## Abgeschlossener Arbeitsstand 05.12.2026
Getesteter Code-Commit: 3462bd77fd68348a3547df9f5df06e664e138309
CI: https://github.com/hmiku9457-pixel/TTF-Laudenbach-CMS/actions/runs/47541959954
- [x] npm ci mit Lockfile, bestehende Parser-Regressionen, neue Demo-/Dateiformat-/GitHub-Mocktests
- [x] TypeScript/Vite-Build, lokale OCR-Assets
- [x] 4 Chromium-Smoketests (News-Publikation simuliert, Rollen, Medien, OCR-Textparser)
- [x] PostgreSQL-Vertragstest mit RLS/Grants, Rollen, Entwurfsversionen, Audit, private Buckets
- [ ] Pages-Deployment: configure-pages scheitert ausschließlich an noch nicht aktiviertem Pages-Hosting (404).
- [ ] Echte Supabase-Anmeldung, Edge Function Runtime, Storage und GitHub App Integration; keine produktive Publikation.
- [ ] Browser-OCR mit echten Screenshots, produktive Medienverwaltung, WYSIWYG, vollständiger Sportimport und Ranglistenworkflow, Benutzer-/Rollenverwaltung im Backend, Veröffentlichungsscheduler, Live-Status.
Phase 0: 8/9 organisatorische Schritte vorbereitet/erledigt, 0G offen (Supabase). 1A Code & CI erledigt, Pages offen. 1B–1F vorbereitete Implementierungen, keine produktive Abnahme. 1G–1Q erste Demo- bzw. teilweise produktive Editor-Implementierung, kein 1:1-Funktionsabschluss. 1R–1V ausstehend.
Die produktive Vereinswebsite und bisheriges Pages CMS wurden nicht verändert.

## 19.12.2026 – Paket A, Infrastruktur
- GitHub Pages Deployment erfolgreich; Custom Domain später.
- Vereinsprojekt in Frankfurt (`cwrsupgyjmribmthcvoz`) eingerichtet. London-Projekt entfernt.
- Zwei Migrationen angewendet und im Repository versioniert: 12 Tabellen mit RLS, 5 Rollen, 66 Berechtigungen, 3 private Storage-Buckets. Keine Browser-Grants oder direkt aufrufbare CMS-RPCs, Audit-Log gegen UPDATE/DELETE/TRUNCATE durch service_role geschützt. Produktive Schreibzugriffe deaktiviert.
- Security Advisor: nur erwartete INFO-Hinweise für bewusst fehlende Client-Policies. Performance: fehlende FK-Indizes ergänzt, ungenutzte Indizes erwartbar bei leerer Datenbank.
- Offen: Repository-Variablen, Auth, Edge Functions, Integrationstests, Domain. Historische Blocker oben beschreiben den Stand vom 05.12.

## 19.12.2026 – Paket B, Schritt B.1
- SQL-/Build-/Browser-Tests der ersten Migrationen erfolgreich: https://github.com/hmiku9457-pixel/TTF-Laudenbach-CMS/actions/runs/50466122907.
- Repository-Variablen für Frankfurt vom Administrator gesetzt. Erneuter Pages-Build wird geprüft.
- `cms-api` v1 in Frankfurt deployed mit Gateway-JWT-Prüfung plus serverseitiger `auth.getUser(token)`-Prüfung und aktueller DB-Berechtigungsprüfung. Ohne Bearer-Token liefert GET /me HTTP 401. Noch kein echter Login getestet.
- Bestehende Importmap (`deno.json`) für gemeinsame YAML-Verarbeitung beim Deployment verwendet. Keine produktive GitHub-Schreibfunktion.

## 19.12.2026 – Paket B, Schritt B.3
- Live-Deployment mit GitHub-Actions-Quelle und verifiziertem Vite-Bundle erfolgreich. Erster echter Login durch den Administrator bestätigt. Öffentliche und anonyme Registrierung deaktiviert. Geschütztes Admin-Profil mit 66 Berechtigungen initialisiert.
- Produktive Benutzer- und Rollenverwaltung: bestätigte vorhandene Auth-Konten aktivieren/deaktivieren, Anzeigenamen, Rollen zuweisen; individuelle Rollen anlegen, bearbeiten und löschen, solange sie unzugewiesen sind. Verwaltungsrechte sind der geschützten Admin-Rolle vorbehalten.
- Service-only RPCs; aktuelle Autorisierung im Backend und nochmals innerhalb der Transaktion. Revisionsschutz, Audit, Schutz vor Selbst-Aussperrung und Änderungen an geschützter Rolle. Isolierte SQL-Tests sowie Rollback-Integrationstest auf Frankfurt bestanden. Edge Function `cms-api` v2 deployed.
- Rollen anlegen, bearbeiten und löschen vom Administrator im Live-CMS bestätigt. Offen: Rollen zuweisen und Benutzerkonten testen, Anlage neuer Auth-Konten in der CMS-Oberfläche, erzwungener Passwortwechsel und Passwortreset, GitHub OAuth. Keine produktiven Schreibzugriffe auf die Vereinswebsite.


## 19.12.2026 – Paket B, Schritt B.4
- Neue Benutzerkonten mit geprüfter E-Mail-Adresse, Anzeigename und Rollen administrativ anlegbar. Keine SMTP-Abhängigkeit, keine öffentliche Registrierung. Zufällig generiertes temporäres Passwort wird einmalig angezeigt; keine Klartextspeicherung im CMS.
- Beim ersten Login verpflichtender Passwortwechsel, eigenes Passwort ändern und administrativer Reset anderer Konten. Mindestens 12 Zeichen (maximal 72 UTF-8-Bytes) in der CMS-Passwortmaske, aktuelles Passwort beim Selbstwechsel prüfen. CMS-Sitzungen vor dem Passwortvorgang werden serverseitig ungültig; neue Anmeldung nötig.
- Migration 20261219091607 angewendet und Edge Function v3 deployed. Isolierte SQL-Vertragstests, lokale Build-/Parser-/Vertragstests erfolgreich; echtes Supabase-Profil und Session-Grenzen geprüft. Security Advisor meldet bewusst fehlende Client-RLS-Policies und nicht aktivierten Schutz vor geleakten Passwörtern (Free-Tarif).
- Offen: produktiver End-to-End-Test mit einem separaten Testkonto (Anlegen, Rollen, erstes Login, Passwortwechsel, Reset, Sperren). Permanente Kontolöschung absichtlich noch nicht umgesetzt; Konten deaktivieren. Bei einem unterbrochenen Passwortvorgang bleibt das Konto eingeschränkt und kann nach fünf Minuten erneut bearbeitet werden.
- Weiter: B.5 GitHub OAuth, B.6 Gesamtabnahme Benutzerverwaltung. Paket C GitHub App. Produktive Webseiten-Schreibzugriffe bleiben deaktiviert. UI-Optimierung zurückgestellt.

### B.4 – Logout-Hotfix
- Erster produktiver Test meldete einen blockierten Logout nach Passwortwechsel. Einheitlicher Logout-Pfad mit begrenzter Wartezeit, Entfernung ausschließlich der projektbezogenen Auth-Speicherwerte und Neustart der Oberfläche; nach erfolgreichem Passwortwechsel automatische Weiterleitung zum Login.
- Abgelaufene/gesperrte CMS-Sitzungen (`/me` 401/403) werden lokal beendet, ohne Backend-Berechtigungen zu lockern. Neue Browser-Regressionstests mit synthetischen Auth-Antworten (Passwortwechsel, Logout-Fehler, abgelehnte Sitzung, hängende Logout-Anfrage). Keine Änderung der Datenbank oder Nutzerpasswörter.

- Alle drei isolierten Chromium-Regressionstests lokal bestanden (einschließlich erneutem Login nach Passwortwechsel); produktiver Retest durch Administrator offen.

### B.4 – Konfliktbehandlung
- Administrator bestätigte Kontenerstellung, Erstlogin, Passwortwechsel, Anmeldung, Rollenanzeige und Passwortreset. Die erste Kontosperrung wurde mit HTTP 409 abgewiesen, weil der Passwortwechsel des Testkontos die Verwaltungsrevision in der Zwischenzeit erhöht hatte.
- Nach manuellem Neuladen ist die Sperrung gespeichert. Produktive Datenbankprüfung: ein gesperrtes Profil, null Berechtigungen und null gültige CMS-Sitzungen für gesperrte Profile. Keine Änderung der Auth-Konten durch diesen Hotfix.
- Bei HTTP 409 wird jetzt automatisch die aktuelle Verwaltungsrevision geladen und der Konflikt sichtbar erklärt. Keine automatische Wiederholung potenziell veralteter Änderungen; Administrator prüft die aktualisierten Angaben und bestätigt erneut.
- Fünf isolierte Chromium-Auth-Tests (inkl. Sperrung und Konflikt/erneuter Speicherung), Build und bisherige automatisierte Tests lokal erfolgreich.

## 19.12.2026 – Paket B, Schritt B.5 (entfällt)
- B.4 vom Administrator vollständig bestätigt, inklusive Kontosperrung. Konflikt-Hotfix und zugehörige CI- sowie Pages-Workflows erfolgreich.
- Entscheidung: keine GitHub-Anmeldeoption, da Vereinsmitglieder in der Regel kein GitHub-Konto besitzen. Login ausschließlich über E-Mail und Passwort, Kontoanlage und Reset ausschließlich administrativ. Öffentliche und anonyme Registrierung bleiben deaktiviert. GitHub OAuth ist nicht konfiguriert; Schaltfläche und Anmeldeaufruf aus CMS entfernt.
- Die separate serverseitige GitHub App für Zugriff auf Webseiteninhalte und Veröffentlichung bleibt Teil von Paket C. Kein GitHub-Konto zum Bedienen des CMS erforderlich.

## 19.12.2026 – Paket B, Schritt B.6
- Live-Konfiguration bestätigt: E-Mail ist einziger aktivierter Auth-Anbieter, öffentliche Registrierung deaktiviert.
- Live-Datenbankprüfung: ein aktiver geschützter Administrator, ein deaktiviertes Testkonto, keine Berechtigungen oder gültigen CMS-Sitzungen für gesperrte Profile. Keine öffentlichen CMS-Tabellen ohne RLS, keine direkten CMS-RPC-Grants an anon/authenticated, keine öffentlichen Storage-Buckets. Produktive Schreiboperationen bleiben deaktiviert.
- Security Advisor: unveränderte INFO-Hinweise für bewusst fehlende Client-RLS-Policies und WARN für deaktivierte Erkennung kompromittierter Passwörter (Free-Tarif). Keine Ausweitung von Rechten.
- Build, Unit-/Parser-/Vertragstests sowie zehn lokale Chromium-Tests erfolgreich, einschließlich E-Mail-only-Anmeldung. Änderungen an Auth-Anbietern oder Auth-Konten nicht erforderlich. Fachliche Paket-B-Abnahme durch Administrator bestätigt; abschließendes Deployment der E-Mail-only-Oberfläche über CI.
- Nächster Schritt: Paket C, separate serverseitige GitHub App zunächst für Lesezugriff. Veröffentlichung erst nach Test und ausdrücklicher Freigabe.

## 19.12.2026 – Paket C, C.1/C.2 – GitHub-Leseanbindung
- Separate GitHub App und drei Edge-Secrets laut Administrator eingerichtet. App ausschließlich für Webseiten-Repository `hmiku9457-pixel/TTF-Laudenbach`, `main`, Contents und Actions read-only; produktive Schreiboperationen bleiben deaktiviert. Alle 13 vorgesehenen JSON-Inhaltsdateien direkt im Quellrepository gefunden und als JSON-Objekte validiert.
- Erster Test der News-Abfrage meldete HTTP 500. `cms-api` v7 mit expliziter, geheimnisfreier GitHub-Fehlerdiagnose deployed. PEM-Schlüssel werden bei realen, escaped oder abgeflachten Zeilenumbrüchen normalisiert; App-/Installation-ID werden getrimmt. Getrennte Diagnosen für Schlüssel, JWT-Signatur, Installationstoken und Repository-Lesezugriff. Keine Rohfehler oder Schlüssel/Tokens in Logs/Antworten.
- Neue Node-Vertragstests für PEM-Formate, Fehlerabgrenzung und ausschließlich read-scoped Installationstoken erfolgreich. Echte Verbindung muss durch angemeldeten CMS-Benutzer bestätigt werden; noch keine Website-Veröffentlichung.

### C.2 – Echte Verbindung bestätigt
- Administrator korrigierte die PEM-Angabe direkt in Supabase; nachfolgende News-Liste lieferte HTTP 200 über die echte GitHub-App und vier Einträge wurden im CMS bestätigt. Auch der Abruf einer bestehenden News-Datei lieferte HTTP 200. Der Schlüssel wurde nicht an den Chat oder das Repository übertragen.
- Sammlungsliste zeigt explizit Ladezustand, Zahl der geladenen GitHub-Einträge oder Fehler an; erste vorhandene News wird geöffnet. Mock-Regressionstest prüft Sammlung, Auswahl, Anzeige und deaktivierte Publikation bei Leserechten. Build, Node- und sieben Auth-Browsertests lokal erfolgreich.
- Noch zu prüfen: alle produktiven Redaktionsmodule, private Entwurfserstellung/Verwerfen und sichere Schreib-/Konfliktstrecke. Keine Schreibberechtigung anfordern oder produktive Veröffentlichung aktivieren, bevor die Lesefunktion abgenommen und Schreibtests geplant sind.

### C.2 – Fachliche Leseabnahme und klarer Lesemodus
- Administrator meldet, dass alle vorgesehenen Redaktionsbereiche geöffnet und geladen werden konnten. Funktionale Abnahme des Lesezugriffs erfolgt.
- Inhalte starten für jeden Benutzer (auch Administratoren) im schreibgeschützten Lesemodus. Native Eingabefelder, Texteditor, Listen-/Bausteinaktionen und formatierende Buttons sind deaktiviert und optisch als gesperrt erkennbar. Personen mit reinen Leserechten können keinen Entwurfsmodus öffnen.
- Nur berechtigte Benutzer können über eine ausdrückliche Aktion den Entwurfsmodus aktivieren. Entwurf speichern wird erst bei tatsächlicher Änderung verfügbar; Abbrechen oder erfolgreiches privates Speichern kehrt in den Lesemodus zurück. Authentifizierung, Rechteprüfung und GitHub-Schreibsperre unverändert.
- Lokale Build-/Unit-/Parser-Tests sowie zwölf Chromium-Browsertests bestanden, darunter deaktivierte Felder für Leser und expliziter Entwurfsmodus mit Abbruch/Speichern für Redakteure. Keine produktive Veröffentlichung oder Änderung an bestehenden Benutzerkonten.

## 19.12.2026 – Paket C.3 und UI-1
- C.3 fachlich abgenommen: private Entwürfe erstellen, speichern, laden und verwerfen; unterschiedliche Benutzer arbeiten an eigenen Entwürfen, gleiche Benutzer in parallelen Tabs erhalten Versionskonflikt. Neuer News-Entwurf mit gültigem Dateinamen bestätigt.
- UI-1: gruppierte, einklappbare Hauptnavigation; Dashboard mit echten berechtigungsabhängigen Kennzahlen; kompakte Arbeitsbereiche mit Suchliste für Benutzer, Rollen, News, Links und Navigation. Temporäres Passwort am ausgewählten Benutzer, nur einmalige Anzeige. Navigation mit lokaler Strukturvorschau (keine pixelgenaue öffentliche Website, keine externen Aufrufe). Entwurfsübersicht mit Ziel-/Eigentümer-Tags, Filter und direktem Öffnen des ausgewählten Entwurfs; fremde Entwürfe nur lesend im Rahmen bereits bestehender Serverberechtigungen. Publikationsschaltfläche vorbereitet, weiterhin deaktiviert.
- Mannschaftsmeldung: separate Karten und Spielerstamm, anlegen/umbenennen/entfernen, Mannschaftsführer, Foto und Bildbeschreibung, Drag & Drop zwischen Teams und innerhalb der Meldereihenfolge, alternative Tastatur-Aktionen, manuelle QTTR-Pflege. Entfernen eines Teams hebt Zuordnungen auf, löscht keine Spieler. Initiale Daten aus den beiden bestehenden Spielerdateien und teams.json am selben GitHub-Commit. 7 Mannschaften und 48 eindeutige Namen aus 50 Meldungen; zwei Doppelzuordnungen (Herren/Jugend) zur expliziten Klärung zunächst unzugeordnet. Neun fehlende QTTR bleiben leer; Vor-/Nachname anhand des ersten Leerzeichens getrennt, überprüfbar/editierbar. Original-Meldungsattribute bleiben in legacy erhalten. Private Entwürfe ausschließlich im vorhandenen teams:single-Objekt, keine neue DB-Tabelle, keine zusätzlichen Browserrechte.
- Beide Spielerdateien nur als fest allowlistete Lesequellen freigegeben, niemals als Schreibziel. Roster-Entwürfe bewusst vor Veröffentlichung gesperrt: vor C.4 müssen Website-Renderer, Ranglisten-Import und Scraper auf die kanonische CMS-Meldung umgestellt, deren bisherige historischen Daten und Links geschützt und die zusätzlichen Quellrevisionen bei Veröffentlichung geprüft werden. Bis dahin bleibt die Live-Seite unverändert und der bisherige Scraper läuft weiter. Bei Änderung der Quellmeldungen wird ein bestehender Roster-Entwurf als Konflikt gesperrt.
- C.4: pro Modul gesonderte Berechtigung „Fremde Entwürfe veröffentlichen“ zusätzlich zum normalen Veröffentlichungsrecht; Autor und Publisher getrennt auditieren. Freigabe und sichere atomare Veröffentlichung zunächst in Testumgebung, keine produktiven Schreiboperationen bis Abnahme.
- Nächste Phasen: C.4 Veröffentlichungsprozess inklusive sicherer Mannschaftsmeldungs-Migration; D Medien/Galerien/Textbearbeitung; E geschützte Sportdaten- und Ranglisten-Importe inkl. Abgleich/Konflikte und Link Management; F Dashboard/Audit/Status, mobile Optimierung, Gesamttest, Custom Domain, Übergabe/Ablösung altes CMS und öffentliche Redaktionsseiten. Future Improvements: QTTR-Import, automatischer News-Dateiname, weiterführende UI-Optimierung.
- Lokale Abnahme: TypeScript/Vite-Build, Screenshot-/Ranglisten-Parser, 20 Node-Tests, 4 Demo-Browsertests und 12 Browser-Auth-/UI-Tests erfolgreich. Reale Quellmeldungen als Read-only-Plausibilitätsprüfung erfolgreich normalisiert. Edge Function cms-api v9 erfolgreich deployed, JWT-Prüfung bleibt aktiviert; unangemeldeter Zugriff auf Mannschaftsinhalt liefert HTTP 401. Fachliche Abnahme mit echtem CMS-Login und manuell gespeicherten Testentwürfen steht aus.

## 19.12.2026 – Kombipaket C.4 + E (technische Umsetzung, Abnahme offen)
- Altimporte: ChatGPT-Tagesabgleich pausiert; Assistenten-GitHub-Workflow und Playwright-Scraper stillgelegt, Skripte und historische Daten bleiben. Screenshot-/Ranglisten-Workflow löst nicht mehr aufgrund von Skript-/Konfigurationsänderungen aus. Alte manuelle Importe prüfen veröffentlichte Korrekturen und brechen bei Konflikten ab.
- Datenbankmigration: separates Modulrecht `publish_others`, Administrator provisioniert; private Entwürfe unverändert. Auswahl mehrerer Entwürfe, rechtsgeprüfte serverseitige Vorschau, Versionen/Pfade, atomarer GitHub-Commit (nicht force), Job-Snapshot/Verlauf und Fehlerzustände, Sperre unklarer Aufträge. Live-Marker bestätigt nur exakte Build-Commit-ID. Live-Schreibschalter bleibt bewusst aus; GitHub-App-Schreibrecht und echte Veröffentlichung sind offene Abnahme.
- Mannschaften: JES, Jugendmannschaft, unabhängige Reihenfolge, duale Meldung maximal eine Jugend- und eine Herrenmannschaft. Bestehende Doppelmeldungen bewusst bestätigen. Veröffentlichung der kanonischen Meldung erzeugt beide bisherigen Spielerdateien; öffentliche Mannschaftsstruktur (zusätzliche/entfernte Seiten) noch separat migrieren.
- Sport: echte GitHub-Quellen für Ergebnisse/Tabellen/Spielpläne, gemeinsame Liga Herren II/III, browserlokale OCR mit Vorschau und Bestätigung, private Entwürfe, Quellrevisionen, manuelle Feldschutzliste. Rangliste nutzt vorhandenen geprüften Workflow; Ranglistenberichte deshalb separat freigeben, Status muss dem GitHub-Stand entsprechen. Quellenlinks manuell verwaltbar, ohne Linkprüfung. Dashboard ergänzt fehlende Spiele/Berichte bei Leserecht.
- Build, Parser und 24 Node-Tests erfolgreich; Migration/Edge mit aktivierter JWT-Prüfung bereitgestellt. Browser-Regression auf CI ausstehend (lokale Chromium-Installation nicht nutzbar). Keine Inhaltsdaten produktiv veröffentlicht. Fachliche Abnahme: eigener/fremder Entwurf, Mehrfachprüfung, JES, Mannschaftsmeldung/öffentliche Anzeige, Sportkorrektur und Blockade eines alten Imports, OCR/Ranglistenbericht, Quellenübersicht.
- Nächste Phasen: C.4+E-Abnahme und kontrollierte erste Live-Veröffentlichung; D Medien, Galerien und Rich-Text / UI-2; F Status/Audit-Vertiefung, mobile Darstellung, Gesamttest, Subdomain, Dokumentation/Übergabe, alte Redaktionsseiten nach Abnahme abschalten. Future Improvements: Wiederherstellung, QTTR-/Spielerimport, automatischer News-Dateiname, weiterführende Importautomatik und Konfliktauflösung.

## 19.12.2026 – C.4 + E, Stabilisierung 1
- Dashboard in ruhigem Raster und Redaktions-/Sport-/Administrationsgruppen; klickbare Karten mit klarer Aktion.
- Spielerstamm: Hinzufügen und Bearbeiten per Dialog auch direkt aus dem Lesemodus bei vorhandener Bearbeitungsberechtigung, JES direkt auf Spielerkarte; Änderungen bleiben private Entwürfe. Abwahl von JES hebt eine zusätzliche Zuordnung nach Bestätigung auf.
- Ergebniseditor: zweispaltig bei genügend Platz; eigener Importbereich, lokaler OCR-Worker samt fest gepinnten Sprachmodellen, Korrektur von Zuordnung und Ergebnis, manuelle Ergänzung und Bestätigung vor Entwurfsübernahme. Tabellen: S/U/N und Spielverhältnis als Eingaben, abgeleitete Partien/Punkte/Differenz und automatische Reihenfolge, serverseitige Plausibilitätsprüfung; bei exakt gleichen Werten bleibt Quellreihenfolge. Gemeinsame Liga Herren II/III bleibt synchron.
- Ranglistenstatus aus dem aktuellen GitHub-Quellstand statt potenziell veraltetem Live-Status; Auswahl beim Filterwechsel zurücksetzen, leere Zustände und fehlende Ergebnisse gesondert darstellen, Vorschau der Rangliste rechts. Quellprüfung: Saison 2026/27, 36 erfasste Herrenbegegnungen und 6 mit fehlendem Ergebnis. 7 Spielplan- und 7 Tabellenlinks aus vorhandener Konfiguration vorbelegt; keine allgemeinen Spielbericht-URLs erfunden.
- Entwürfe nach Zielobjekt gruppiert, Autor-/Statustags, explizite Freigabebereitschaft mit Revision und Audit, inhaltliche Änderungen setzen Freigabe zurück. Nur gültige, explizit freigabebereite und berechtigte Entwürfe erscheinen in Publikationsauswahl; Einzel- und Sammelprüfung mit objektbezogener Diagnose. Datenbankmigration und Edge v12 aktiv, JWT-Prüfung unverändert; alle sechs vorhandenen Entwürfe erhalten, zunächst in Bearbeitung. Produktive Schreibsperre bleibt bewusst aktiv.
- Lokaler Build und Node-/Parser-Tests bestanden; echte lokale OCR mit synthetischem Ergebnisbild erfolgreich, alle sieben vorhandenen Tabellensortierungen stimmen mit der automatischen Berechnung überein. Fachliche Abnahme mit echten Screenshots und realem CMS-Login offen. Nächste Phasen: C.4+E-Abnahme inkl. kontrollierter erster Live-Publikation, D/UI-2, F Abschluss und Übergabe.

## 19.12.2026 – C.4 + E, Stabilisierung 2
- Freigabebereitschaft direkt im gespeicherten Entwurf (alle produktiven Inhalts- und Sporteditoren); bestehende API und Rechte/Versionen bleiben maßgeblich; ungespeicherte Eingaben müssen zuerst gespeichert werden.
- Browserlokale Screenshot-Vorschau mit vergrößerbarem Original, ohne Upload. Dynamischer OCR-Korrekturstatus, unveränderte Ergebnisse werden nicht übernommen; manuell korrigierte Werte sind sofort neu geprüft. Spielplan-OCR zu bestehenden Begegnungen (Datum, Uhrzeit, optionaler Spielort), ausdrückliche Bestätigung, keine Erfindung unbekannter Partien. Datumsänderungen für gespielte Partien bleiben gesperrt. Mannschaftsliste kennzeichnet geänderte/speicherte/freigabebereite Zeilen; Derby-Änderungen werden für beide Teams zusammengeführt.
- Rangliste: autorbezogene Ergebnisentwürfe auf aktueller Basis als vorläufige Grundlage. Bericht bindet erwartetes Ergebnis und Berichtsrevision; Veröffentlichung erst nach Veröffentlichung des passenden Ergebnisses, auch bei inzwischen geändertem GitHub-Head; ältere Berichte ohne Ergebnisbindung nach Basiswechsel erneut prüfen. Keine Vermischung fremder Entwürfe. Vollständige Live-Vorschau mit Rang und Einsätzen, Filter und Hervorhebung geänderter Zeilen. Quellenlinks ohne Spielbericht-Spalte (historische Werte bleiben erhalten).
- Lokale Parser-/29 Node-Tests und Produktionsbuild bestanden. Zusätzliche Browser-Regressionsprüfungen für direktes Freigeben, Screenshot-Vorschau, Spielplan-Import und Ranglisten-Vorschau mit Ergebnisentwurf. Keine Datenbankschema-Änderung, produktive Veröffentlichung weiterhin gesperrt. UI-Paket 2 zurückgestellt bis fachliche Funktionsabnahme.

### Stabilisierung 2 – Hotfix Ranglisten-Vorschau
- Globalen Sidebar-Stil auf die eigentliche Seitennavigation begrenzt; Ranglisten-Vorschau als eigenständige Inhaltsregion mit explizitem Textkontrast, kompakter Tabelle (Rang, Spieler, Einsätze), farblicher Änderung und Differenz, fixierter Tabellenüberschrift und separat scrollbarer Liste. Suche und Betroffenenfilter bleiben erhalten. Keine Änderung der Veröffentlichungs- oder Ranglistenberechnung.

### Stabilisierung 2 – Spielplan-OCR
- Beim Erkennen werden unveränderte, eindeutig zugeordnete Termine in der Korrekturliste ausgeblendet; Hinweise auf die Zahl ausgeblendeter Partien und keine Terminänderungen. Unvollständige, mehrdeutige oder geänderte Einträge bleiben prüfbar; manuell zum Bearbeiten ausgewählte Zeilen bleiben während der Bearbeitung sichtbar. Keine Änderung an Ergebnis- oder Tabellen-OCR oder Veröffentlichungslogik.

### Stabilisierung 2 – Ergebnis-OCR
- Bereits in der aktuellen Ergebnisansicht (einschließlich eigener Entwürfe) enthaltene, identisch erkannte Endstände werden in der OCR-Korrekturliste ausgeblendet. Neue, abweichende oder unvollständige Ergebnisse bleiben zur Prüfung sichtbar; bestehende manuelle Korrekturmöglichkeit bleibt erhalten.

## 19.12.2026 – C.4 + E, Stabilisierung 3 vor Paket F
- Rangliste: Direktlink von einer Begegnung ohne Ergebnis zur richtigen Mannschaft und eindeutig identifizierten Partie im Ergebniseditor (bei Bearbeitungsrecht direkt Eingabe fokussiert). Schutz vor ungespeicherten Änderungen und Modulrechte bleiben bestehen; bei fehlender eindeutiger Zuordnung Hinweis statt falscher Auswahl.
- Ergebnisse: Fehlende Ergebnisse nach Berliner Kalenderdatum (ab Folgetag) automatisch an Mannschaft und Partie markieren; laufende/kommende Spiele nicht als überfällig markieren. Berücksichtigt den eigenen aktuell bearbeiteten Ergebnisentwurf.
- Ranglistenentwurf: Änderungsvergleich unabhängig von der JSONB-Objektfeldreihenfolge; Speichervorgang und echte ungespeicherte Eingaben weiterhin geschützt. Analog Sportentwürfe.
- Entwurfübersicht: kompakte Übersicht aller geänderten Sportdatenzeilen pro Mannschaft mit Feldwerten, bei identischer Quellrevision mit Vorher-/Nachher-Werten. Bei abweichender/unverfügbarer Basis nur Entwurfswerte anzeigen und darauf hinweisen. Berechnete Tabellenfelder bleiben automatisch.
- Mannschaftsmeldung: ungeklärte Doppelmeldungen namentlich mit ursprünglichen Mannschaften anzeigen, direkte Zuordnung im Dialog inkl. expliziter JES-Auswahl. Keine automatische Auflösung und keine Live-Schreiboperation.
- Lokaler Produktionsbuild und 29 Node-/Parser-Tests bestanden. Vier zusätzliche Browser-Regressionstests; Ausführung auf GitHub Actions, da lokale Chromium-Binärdatei fehlt. Kein Datenbank- oder Edge-Functions-Deployment erforderlich. Live-Veröffentlichung bleibt gesperrt.

## 19.12.2026 – Paket F · v0.4.0 (Abnahmekandidat)
- Dashboard: freigabebereite Entwürfe, letzter beobachteter Live-Erfolg, fehlerhafte/unklare Aufträge, berechtigungsabhängige Zeitpunkte der Sportquellen und Import-/Website-Workflowstatus. Historische bzw. nicht verfügbare Daten explizit kennzeichnen. Keine Reaktivierung stillgelegter Flows.
- Aktivitätenprotokoll (audit.read) mit Filtern, Cursor, Akteur/Objekt/Version, Freigabestatus, Rollenrechte vorher/nachher, Kontoverwaltung und Publikationsautoren; keine Inhalts-Snapshots oder Geheimnisse an den Browser. Geprüfte Screenshot-/Textimporte atomar mit erfolgreichem Draft-Save protokollieren. GitHub-Importläufe separat aus Actions.
- Rollenbasiertes Vier-Augen-Prinzip: neues Modulrecht publish_self (zunächst ausschließlich geschützter Admin); fremde Freigabe weiterhin publish_others. Prüfung in UI, Edge und DB-Transaktion. Exakt beobachteten Live-Commit dauerhaft als bestätigt protokollieren; unklare Aufträge nicht automatisch wiederholen. Gate bleibt aus.
- PostgreSQL-Migration 20261219210633 in Frankfurt: acht Entwürfe, zwei Profile und 58 Audit-Ereignisse unverändert; 12 neue Selbstfreigaberechte, Browser-/Anon-RPC-Zugriff verweigert, administrativer Auditabruf erfolgreich. Security Advisor meldet bewusst backend-only RLS ohne Browser-Policies und eine bestehende Warnung zur deaktivierten Leaked-Password-Prüfung. Letztere separat prüfen; keine Tarifänderung vorgenommen.
- Mobile Grundfunktion, technische/Redaktions-/Administrationsdokumentation, Custom-Domain DNS-Prüfung durch Administrator bestätigt; HTTPS-Zertifikat noch abzuwarten. Lokaler Produktionsbuild und 30 Fachtests erfolgreich; Browser-/SQL-Regressionsprüfungen in CI. Kontrollierte erste echte Veröffentlichung und finale Umstellung des Alt-CMS stehen aus, Paket D zurückgestellt.
- Pages-Deployment auf Custom Domain verifiziert (GitHub meldete noch HTTP); nicht-lokale unverschlüsselte Origins zeigen ausschließlich HTTPS-Hinweis und laden Auth nicht. HTTPS-Zertifikat und direkte Anmeldung nach Aktivierung durch Administrator prüfen.

## 19.12.2026 – Paket D.2 + D.3
- Galerie: Albumkarten mit Foto und Bildanzahl, flache Fotoübersicht, Einzelvorschau, Auswahl, Sortierung und Titelbild (erstes Foto), Album-/Bildbeschreibungen. Entfernen trennt die Zuordnung; keine physische Löschung.
- Mediathek: Repository-Medien und eigene private Uploads; Mehrfachupload, optionale unveränderte Originaldatei, Standardoptimierung bis 2400 px, 84 % Qualität (JPEG/WebP/PNG, GIF/PDF unverändert), 15 MiB pro Datei. Serverseitig Berechtigungsprüfung, MIME-Signatur, privater Bucket, Eigentümerfilter, kurzlebige Vorschau-URLs. Keine Schemaänderung; keine direkte Browserfreigabe des Buckets.
- News/Webseitentexte: visueller Markdown-Editor, Formatierungswerkzeuge, Medienauswahl, sortierbare Inhaltsblöcke, Inhaltsvorschau, Quelltextmodus. Bestehende Datenschemata bleiben erhalten; Vorschau ist keine pixelgenaue Website-Simulation.
- Private Referenzen sind stabile IDs (`cms-media:<uuid>`); Uploads werden nur dem Besitzer angezeigt. Entwürfe mit privaten Referenzen oder temporären Storage-URLs können serverseitig nicht veröffentlicht werden. D.4 ergänzt die eigentliche Medienpublikation und Vorschau fremder noch privater Medien. Bestehende öffentliche Medien und Publikationswege bleiben unverändert.

## 20.12.2026 – Paket D.2.1 + D.3.1
- Galerie: Aktivieren, Deaktivieren und Löschen direkt auf Albumkarten und in der Albumansicht; vorgemerkte Löschungen bis zur Veröffentlichung sichtbar und umkehrbar. Inaktive Alben werden als `inactive_albums` im Quellmanifest erhalten; der vorhandene Webseiten-Generator liest weiterhin ausschließlich `albums`. Keine Änderung des Live-Webseitenrepositorys notwendig.
- Medien: eigene private Uploads nach Prüfung sämtlicher gespeicherter Entwürfe entfernbar (Storage API, keine direkten Storage-SQL-Löschungen). Transaktionale Reservierung und Draft-Trigger verhindern Referenzen auf gesperrte/gelöschte Dateien. Fehlgeschlagene Storage-Entfernungen können erneut versucht werden. Veröffentlichte Dateien werden nur reversibel vorgemerkt (eigene Markierung je Benutzer, Git-Blob-Revision, Verwendungsprüfung); endgültige Löschung bleibt D.4 vorbehalten. Medienverwendungen in bekannten Repository-Quellen und gespeicherten Entwürfen; unvollständige Prüfung sichtbar, fremde Entwürfe nur aggregiert.
- Redaktion: eine visuelle Arbeitsfläche im Vereinsseiten-Farbschema, Titelbild und Titel in Position, Inline-Markdown-Editor, Spalten, Event-/Bild-/Galeriebausteine und kontextbezogene Einfügepunkte. Neue Bausteine per Palette/Drag & Drop oder Klick, vorhandene sortierbar. Seiteneinstellungen separat. Scriptfreie lokale Blob-Seitensimulation mit aktuellem öffentlich konfiguriertem Menü, Vereinsfooter und Website-CSS; kein Upload von Entwurfsdaten. Feste/dynamische Website-Bereiche bleiben gekennzeichnete Platzhalter statt vollständigem Website-Build.
- Migration 20261219232353 ergänzt private Löschvormerkungen und Sperrprüfung; bestehende Entwürfe und Uploads unverändert, Live-Freigabegate unverändert.

## 20.12.2026 – Paket D.4
- Private Medien können mit freigabebereiten Inhaltsentwürfen veröffentlicht werden. Pfade serverseitig aus Modul, MIME, UUID und sicherem Namen bestimmt; Inhaltsreferenzen inklusive Markdown werden ersetzt. Binärdaten verifiziert und zusammen mit dem Inhalt atomar per GitHub-App committed; identische Blobs wiederverwendet. Limits 30 Dateien / 30 MiB pro Auftrag. Storage-Bereinigung nur nach bestätigtem Commit und ohne weitere Entwurfsverwendung. Fremde private Vorschauen sind auf sichtbare Entwürfe begrenzt.
- Reversible Vormerkungen erhalten eigenen Prüf-/Freigabeschritt in der Mediathek. Öffentliches Bild zunächst aus allen Inhalten (auch inaktiven Alben) entfernen und Inhaltsänderungen separat veröffentlichen. Danach tatsächliche Datei löschen; Prüfung von Repository-Quellen, gespeicherten Entwürfen, Hash und Git-Basis, DB-Single-Writer und Löschreservierung. Eigene/fremde Medienrechte separat; bei unvollständiger Prüfung oder Konflikt keine Löschung. Historische Git-Objekte bleiben erhalten.
- Migration 20261220090137 auf Frankfurt angewendet; SQL-Vertragstest mit Rollback auf Frankfurt erfolgreich, bestehende fünf Entwürfe und produktive Freigabeeinstellung erhalten. Keine echte Medienfreigabe oder Löschung zu Testzwecken ausgeführt. Editor D.3.1 bleibt auf Wunsch vorerst unverändert; UI-Paket 2 folgt nach fachlicher D.4-Abnahme.

## 20.12.2026 – Paket 2.5 / Abschlussvorbereitung
- Mannschaften: separater Spielerstamm mit tabellarischer Direktbearbeitung, QTTR, JES, Inaktiv und bestehender Entfernungsfunktion. Inaktive Spieler sind in der Mannschaftsansicht standardmäßig ausgeblendet und per Suche/Checkbox sichtbar. Zuordnung, öffentliche Mannschaftsmeldungen und historische Ranglistendaten bleiben unverändert.
- Lokaler Screenshot-Import für den Spielerstamm mit Namensabgleich, korrigierbaren Zeilen und expliziter Prüfung. Bestehende Spieler erhalten ausschließlich den bestätigten QTTR-Wert; leere Werte überschreiben ihn nicht. Neue Spieler werden ohne Zuordnung angelegt. Kein neues Supabase-Schema.
- Inhalts-, Sport- und Verwaltungseditoren zeigen beim Verlassen einen internen Änderungsdialog mit Vorher-/Nachher-Werten. Die native Browserwarnung bleibt beim Schließen/Neuladen erforderlich; separate destruktive Bestätigungen bleiben bestehen. Keine automatische Speicherung.
- Ladeanimation mit Tischtennisschlägern und Ball (respektiert reduzierte Bewegung), Freigabestatus der Galerie hinter den Aktionen, verständliche Auswahl zur Veröffentlichung und farbige Verlaufsstatus.
- Version 1.0.0 erst nach Abnahme. Eine echte Screenshot-Stichprobe des Spielerimports und die visuelle Abnahme stehen noch aus.

## 20.12.2026 – Paket 2.5.1
- Kompakte responsive Kennzahlenreihe auf der Übersicht; positive Warnanzahlen und gesperrte Veröffentlichung werden visuell hervorgehoben. Mannschafts-Freigabestatus folgt dem Freigabebutton.
- Spieler-OCR versteht die Q-TTR-Rangliste (Rang, D-Rang, Spielermarker, Verein, Q-TTR, Statussymbol). Eindeutig unleserliche Q-TTR-Zellen werden anhand ihrer Bildposition vergrößert und zweimal numerisch erkannt. Abweichende Ergebnisse bleiben zur manuellen Prüfung offen. Sammelauswahl nur für geänderte, eindeutig zugeordnete Spieler; Prüfung vor Übernahme bleibt zwingend.
- Bereitgestellter Screenshot lokal mit denselben Tesseract-Modellen und äquivalenter Bildausschnittverarbeitung getestet: alle 23 Spieler und QTTR-Werte korrekt erkannt. Screenshot wurde nicht ins Repository übernommen.

## 20.12.2026 – Paket 2.5.2
- Spielerstamm: alle fünf Datenspalten (Vorname, Nachname, QTTR, JES, Inaktiv) per Spaltenkopf auf-/absteigend sortierbar, auch im Lesemodus. Deutsche Namenssortierung, leere QTTR-Werte immer zuletzt, aktive Richtung sichtbar. Nur die Darstellung wird sortiert; Mannschaftsmeldungen und gespeicherter Entwurf bleiben unverändert.

## 20.12.2026 – Paket 2.5.3
- OCR-Spielerimport: orange Warnmarkierung und eindeutiges Label für als neu zugeordnete Spieler, auch wenn sie noch nicht ausgewählt sind. Bei Abgleich mit einem vorhandenen Spieler verschwindet die Markierung.
- Live-Veröffentlichung: CMS-eigenes Bestätigungsmodal mit geprüfter Entwurfsliste, Anzahl betroffener Dateien und Abbrechen/Escape ohne Übertragung. Auch die Veröffentlichung geprüfter Medienlöschungen nutzt das Modal; bestehende serverseitige Prüfungen und Rollenrechte bleiben unverändert.

## 20.12.2026 – Abschluss Version 1.0.0
- Fachliche Abnahme durch Administrator nach Paket 2.5.3; kontrollierte Einzel- und Sammelveröffentlichungen sowie Galerie-Test waren zuvor erfolgreich. Keine weiteren verpflichtenden Fachpakete.
- Abschlussprüfung: produktive Frankfurt-Datenbank gesund, 9 Migrationen, 14 CMS-Tabellen mit RLS und ohne Browserrechte; keine öffentlich ausführbaren CMS-RPCs, alle 3 Speicherbereiche privat. Live-Freigabe bleibt unverändert aktiv.
- Gezielte Abhängigkeitsupdates und konsistente Versionsanzeige aus package.json; Redaktions-, Betriebs- und technische Dokumentation aktualisiert und Wartungs-/Übergabeleitfaden ergänzt.
- Release erst nach erfolgreicher CI und bestätigtem CMS-Pages-Deployment desselben Commits. Website-Inhalte unverändert. Zukünftige Verbesserungen sind separat in maintenance.md dokumentiert.
