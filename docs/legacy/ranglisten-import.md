# Ranglisten-Import
Eigenständige Redaktionsseite: https://www.ttf-laudenbach.de/pages/ranglisten-import.html.
Der Pages-Build erzeugt ranglistenImportStatus.json aus Spielplänen, Master, Meldung, Delta und Saisonarchiv. Öffentlich sind nur Begegnungsstatus, Namen, Mannschaftsmeldung, Zuordnungsfähigkeit und technische Revisionsschlüssel, keine Spieler-IDs oder personenbezogenen Aufstellungen je Begegnung.

1. Fehlende Erwachsenenbegegnung auswählen (Mannschaftsergebnis muss bereits vorliegen).
2. Optional einen oder mehrere Ausschnitte desselben tatsächlichen Spielberichts einfügen. Browser-OCR (Tesseract.js 5.1.1 von CDN) schlägt bekannte Namen vor, ohne TTF-/Gegnerseite zuverlässig zu unterscheiden. Alternativ Spieler manuell suchen.
3. Nur tatsächliche TTF-Spieler auswählen; bei Vereinsduellen beide Seiten; Einzel und Doppel zählen nur einmal. Keine automatische Übernahme einer Mannschaftsmeldung. Die vollständige Aufstellung bestätigen.
4. Aufstellung vormerken; weitere Begegnungen bearbeiten oder Datenblock kopieren.
5. In Pages CMS unter Ranglisten-Import speichern. Die separate Action prüft und berechnet die Ewige Rangliste und veröffentlicht sie. Der Master und Mannschaftsergebnisse bleiben unverändert.

Nur Spieler aus Master oder mit bereits belegter eindeutiger Personen-ID werden akzeptiert. Neue/unbekannte oder mehrdeutige Identitäten müssen separat geklärt werden. Reguläre Begegnungen mit 3–6 TTF-Spielern bzw. vereinsintern 3–12 werden unterstützt; Sonderfälle (z.B. kampflose Spiele ohne Einsatz) separat prüfen. Neue redaktionelle Aufstellungen können mit Revisionsprüfung korrigiert werden; bei einer Korrektur komplette tatsächliche Aufstellung neu eingeben. Originalberichte und ältere Screenshot-Nachweise sind schreibgeschützt. Gleiche Begegnung/Spieler werden nicht doppelt gezählt. Später eintreffende übereinstimmende Originalberichte ersetzen den redaktionellen Nachweis; widersprüchliche Identitäten werden abgelehnt. Der historische Masterstichtag und der zertifizierte Vollständigkeitsstand werden nicht automatisch erhöht. Kein Passwortschutz auf der statischen Seite; Schreibrechte ausschließlich im CMS. Bilder und OCR-Rohtext werden nicht gespeichert. OCR-Vorschläge müssen mit echten Layouts erprobt werden.

## Version 3
Eindeutig zuordenbare OCR-Namen werden vorausgewählt, aber nicht automatisch vorgemerkt. Manuell entfernte oder ergänzte Namen bleiben bei erneutem Erkennen erhalten; automatisch gewählte Namen werden anhand des neuen OCR-Texts neu ermittelt. Die Zugehörigkeit zur TTF-Aufstellung muss weiterhin anhand des Berichts geprüft werden. Der hervorgehobene Bestätigungsbereich zeigt den Prüfstatus und sperrt das Vormerken bis zur gültigen, ausdrücklich bestätigten Auswahl.

## Version 4
Jede sichtbare Mannschaftsgruppe enthält einen Spielplan-Link in der Überschrift. Die URL stammt aus der zentralen saisonabhängigen SPIELPLAENE-Konfiguration und wird im neuen Tab geöffnet.
