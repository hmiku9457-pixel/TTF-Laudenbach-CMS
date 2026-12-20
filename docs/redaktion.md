# Redaktionshandbuch – TTF Laudenbach CMS (v0.4.0)
Stand: 19.12.2026. Zieladresse: https://cms.ttf-laudenbach.de/ (erst mit gültigem HTTPS-Zertifikat verwenden). Keine GitHub-Anmeldung nötig.
## Einstieg
- Mit dem administrativ angelegten E-Mail-Konto anmelden. Temporäres Passwort beim ersten Login ersetzen; danach neu anmelden. Nicht weitergeben.
- Die Übersicht zeigt nur die zugänglichen Bereiche und Betriebsinformationen. Eine fehlende Kennzahl bedeutet nicht automatisch null.
- Inhalte im Lesemodus ansehen. „Entwurf bearbeiten“ öffnen, Eingaben vor dem Speichern prüfen. Gespeicherte private Entwürfe sind keine Live-Änderungen.
## Redaktion
- News: vorhandenen Eintrag auswählen oder neuen eindeutigen Dateinamen anlegen. Webseiteninhalte, Navigation und Links im jeweiligen Editor anpassen. Navigation hat eine Vorschau.
- Galerien und Texteditoren: vorhandene Grundfunktionen, die weiterführende Medien-/UI-Überarbeitung folgt in Paket D. Das Alt-CMS bleibt bis zur Abnahme bestehen; nicht parallel am selben Inhalt arbeiten.
## Spielbetrieb
- Mannschaften: Spieler hinzufügen/bearbeiten, QTTR manuell erfassen und zuordnen. Doppelte Alt-Meldungen explizit klären. JES erlaubt je eine Jugend- und Herrenmannschaft. Keine neuen öffentlichen Mannschaftsseiten ohne separate Migration.
- Ergebnisse: fehlende Ergebnisse ab dem Folgetag sind gekennzeichnet. Screenshot-Import öffnen, Bild oder Text einlesen, Zuordnung/Werte korrigieren, geprüfte Werte übernehmen und speichern. Unveränderte Ergebnisse werden ausgeblendet.
- Tabellen: S/U/N und Spielverhältnis bearbeiten; Rang, Partien, Differenz und Punkte werden berechnet.
- Spielpläne: geänderte Termine kontrollieren (unveränderte werden beim OCR ausgeblendet); Terminänderungen bereits gespielter Spiele separat klären.
- Ewige Rangliste: fehlendes Ergebnis zuerst erfassen; Spielbericht importieren, vollständige Aufstellung manuell prüfen/bestätigen, vormerken, speichern. Ergebnisentwürfe können zur Vorbereitung dienen; Ergebnis zuerst veröffentlichen. Ranglistenimport einzeln veröffentlichen.
- Quellenlinks: Spielplan-/Tabellenlinks manuell verwalten.
## Freigabe und Veröffentlichung
1. Entwurf speichern und zur Freigabe bereitstellen. Jede Inhaltsänderung zieht die Freigabe zurück.
2. In „Entwürfe“ Autoren, Status und Sportdatenänderungen prüfen. Bei Versionskonflikt nicht blind überschreiben; Quellstand und gewünschte Änderung erneut abstimmen. Ergebnis-, Tabellen- und Spielplanentwürfe behalten ihre ursprüngliche Basis. Ändert sich der GitHub-Stand, prüft das CMS die betroffenen Zeilen/Felder einschließlich gespiegelter Daten. Ohne Überschneidung bleibt die Veröffentlichung möglich; ältere Sportentwürfe sind bis zur Veröffentlichung oder bewussten Neuerstellung nur lesbar. Bei einem Konflikt bleibt der Entwurf mitsamt seinen Werten erhalten.
3. Freigabeberechtigte Person wählt einzelne oder bis zu 20 passende Entwürfe und prüft die Vorschau. Die Rolle entscheidet, ob eigene oder nur fremde Entwürfe freigegeben werden dürfen.
4. Erst bei aktivierter produktiver Freigabe und nach ausdrücklicher Bestätigung veröffentlichen.
5. „Commit erstellt“ ist noch keine Live-Bestätigung. Verlauf aktualisieren und die Vereinswebseite kontrollieren. Bei unklarem Status nicht erneut klicken, sondern Administrator informieren.
## Abmeldung
Ungespeicherte Eingaben werden beim Seitenwechsel gemeldet. Vor dem Verlassen speichern oder bewusst verwerfen; am gemeinsam genutzten Gerät abmelden.

## Medien und Galerien – Paket D.4
- Bilder/PDFs in der Mediathek oder im Editor hochladen und einem Inhaltsentwurf zuordnen. Standardmäßig komprimierte Bilder, alternativ Original; Dateien bleiben privat bis zur bestätigten Freigabe. Inaktive Galerien behalten Inhalte und Bilder; das Deaktivieren allein macht Dateien nicht öffentlich unzugänglich.
- Entwurf speichern, zur Freigabe bereitstellen und im Entwurfsbereich veröffentlichen. Die Vorschau zeigt automatisch die neu anzulegenden Mediendateien; sie sind Teil desselben Git-Commits. Fremde Entwurfsbilder können berechtigte Prüfer im schreibgeschützten Entwurf ansehen (nicht in der eigenen Mediathek). Rechte für das jeweilige Inhaltsmodul und Medienfreigabe sind nötig. Große Galerien bei Überschreiten von 30 Dateien/30 MiB in mehreren Veröffentlichungen übertragen.
- Öffentliches Bild entfernen: aus sämtlichen aktiven und inaktiven Alben/anderen Inhalten entfernen, diese Inhaltsänderungen zuerst veröffentlichen. Im Album „Aus Album entfernen & Löschung vormerken“ nutzen (nur aktuelle Albumzuordnung; Entwurf speichern und veröffentlichen), oder Bild in der Mediathek vormerken. Unter Entwürfe → Vorgemerkte Medienlöschungen mit passenden Rechten „Löschung prüfen“, dann „Löschung veröffentlichen“ ausdrücklich bestätigen. Bereits vorgemerkte Dateien erscheinen dort ebenfalls. Abhängige Entwürfe, geänderte Dateien oder unvollständige Prüfungen sperren die Löschung. Verlauf/Live-Stand ansehen. Git-Historie und externe Kopien bleiben davon unberührt.
