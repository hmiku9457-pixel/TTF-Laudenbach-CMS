# Screenshot-Import – Redaktion
Die Redaktionsseite https://www.ttf-laudenbach.de/pages/screenshot-import.html lädt die veröffentlichten Spielpläne und Tabellen. Bilder werden nicht gespeichert oder hochgeladen. Die Browser-OCR (Tesseract.js 5.1.1, Deutsch/Englisch) lädt Bibliothek, Worker und Sprachmodelle von externen CDN-Diensten. Keine vertraulichen Bilder verwenden.

1. Screenshots auswählen, ablegen oder einfügen; Texterkennung starten.
2. Automatische Erkennung prüfen. Bei Problemen Mannschaft und Typ auswählen, OCR-Text korrigieren, erneut auswerten. Vollständige Tabellen mit Rang, Name, Partien, S/U/N, Spiele, Differenz und Punkten unterstützen; Spielzeilen benötigen Datum, Heim, Gast und Ergebnis.
3. Geprüfte Änderungen bestätigen, Datenblock kopieren.
4. Im Pages CMS auf main unter Screenshot-Import in das Feld Geprüfter Datenblock einfügen und speichern.
5. [Importstatus](https://github.com/hmiku9457-pixel/TTF-Laudenbach/actions/workflows/screenshot-import.yml) prüfen. Die bestehende Live-Seite bleibt bei Fehlern unverändert.

Keine GitHub-Tokens in der OCR-Seite, keine Bilder im öffentlichen Repo. Nur bestehende Begegnungen ergänzen, keine neuen Spielpläne und keine Korrektur widersprüchlicher Resultate. Tabellen müssen vollständig sein, mit bekannter Mannschaftsliste und nicht rückläufigen Zählern. Herren II/III teilen sich eine Liga und werden gemeinsam aktualisiert. Gleichartige Daten sind idempotent; ein Konflikt beendet den serverseitigen Import ohne Commit. Mannschaftsspielberichte, Einzel/Doppel und Ewige Rangliste sind in dieser Ausbaustufe nicht automatisch enthalten (echte Bericht-IDs und Aufstellungen müssen unabhängig verifiziert werden). Das Ergebnis ist ein separater, redaktionell bestätigter Importweg neben dem täglichen Assistenten-Import.

Bei Ausfall des OCR-CDN kann Text in den OCR-Textfeldern manuell korrigiert/eingefügt werden. Reale Screenshot-Layouts können von den erwarteten Zeilenformaten abweichen; dann wird kein unsicherer Datensatz übernommen. Die Browser-Vorschau ist keine Veröffentlichungsbestätigung.

## OCR-Nachbearbeitung
Bei bekannten Ligatabellen können verlorene Doppelpunkte, Minuszeichen, zusammengezogene S/U/N-Spalten und eindeutige Rangfehler erkannt werden. Die Vorschau kennzeichnet die Reparaturen. Unlesbare Spielverhältnisse bleiben leer; ein editierbarer Tabellenentwurf verhindert das erneute Abtippen der gesamten Tabelle. Bei erkennbaren Tabellen mit Restfehlern wird ein kontrastverstärkter OCR-Durchlauf versucht. Berechnete Punkte müssen am Original überprüft werden. Erst nach vollständiger Prüfung und manueller Bestätigung wird der Datenblock exportierbar.

## Tabellenentwurf (Version 3)
Die editierbare Tabelle nutzt die gesamte Kartenbreite; schmale Displays zeigen jede Mannschaft als kompakte Karte. Jede manuelle Eingabe bleibt beim erneuten Prüfen und OCR-Durchlauf im Speicher, getrennt nach Screenshot, Liga und Mannschaft. „Änderungen prüfen“ verwendet die korrigierten Zellen direkt, auch wenn noch Werte fehlen. Manuelle Korrekturen können ausdrücklich zurückgesetzt werden; beim Entfernen eines Bildes oder Neuladen der Seite gehen sie verloren. Das Exportformat und die serverseitige Prüfung bleiben unverändert.

## Version 4 – automatische Spieledifferenz
Das Feld +/- ist schreibgeschützt und wird für alle Zeilen vor jeder Prüfung aus dem Spielverhältnis berechnet. OCR-Differenzen dienen nur als Erkennungshinweis; abweichende Werte werden als Korrekturhinweis angezeigt. Ein beschädigtes Spielverhältnis bleibt prüfpflichtig. Die Validierung zeigt Mannschaft und konkrete problematische Zellen an; die serverseitige Prüfung bleibt streng.

## Version 6 – Spielergebnisse korrigieren
Bekannte Begegnungen mit unvollständigem OCR-Ergebnis erscheinen im editierbaren Spielentwurf. Romanische Mannschaftsziffern (II/III) werden abgeglichen; zweistellige Ergebniswerte ohne Doppelpunkt werden als prüfpflichtiger Vorschlag getrennt. Einzelne Ziffern werden nicht zu einem Ergebnis ergänzt. Manuelle Korrekturen bleiben beim Prüfen erhalten. Bereits vorhandene abweichende Ergebnisse werden weiterhin nicht überschrieben.

## Version 7 – mehrere Screenshots und Terminabweichungen
Die Importübersicht zeigt pro Screenshot offene Fehler, gültige Daten und einklappbare OCR-Hinweise. Bei einer eindeutig identifizierbaren, bislang ungespielten Begegnung mit abweichendem Datum (maximal 30 Tage) kann der neue Termin ausdrücklich bestätigt und das Ergebnis ergänzt werden. Der Server prüft Ursprung, Ziel, bisheriges Ergebnis und vorhandene Spielberichte erneut; neue Begegnungen werden nicht angelegt. Uhrzeit und Halle bleiben unverändert. Nur gültige Änderungen werden exportiert.
