# Wartung und Übergabe – Version 1.0.0

Stand: 20.12.2026. Verantwortliche Administration und Redaktion bleiben getrennt. Kein Dauerbetrieb eines lokalen Entwicklungsservers notwendig.

## Übergabe
- Verantwortliche für Administration, Redaktion und Sportdaten benennen; nur benötigte Rollen und Rechte zuweisen. Zweite Person für fremde Freigaben einweisen.
- Login, Passwortänderung, Entwürfe, OCR-Korrektur, Freigabe, Status und Medienlöschung gemeinsam erklären. [Redaktionshandbuch](redaktion.md) und [Betriebsleitfaden](administration.md) weitergeben; keine technischen Schlüssel weitergeben.
- Bestehende Benutzer/Rollen und insbesondere Administrator- sowie Selbstfreigaberechte überprüfen. Inaktive Konten deaktivieren, starke individuelle Passwörter (Passwortmanager) verwenden. GitHub- und Supabase-Administratorkonten mit MFA schützen.
- Alte Redaktionswege nicht parallel verwenden. Abschalten oder Löschen von Alt-CMS/alten Redaktionsseiten separat entscheiden.
- CMS-Version, GitHub Actions (CMS CI, CMS Pages; Website-Deploy/Import), Supabase Advisor und offenen Veröffentlichungsverlauf nach Updates kontrollieren.

## Abschlussprüfung und Sicherheitsgrenzen
- Produktives Supabase-Projekt Frankfurt gesund; neun versionierte Migrationen vorhanden. Alle 14 öffentlichen CMS-Tabellen haben RLS aktiviert, weder anon noch authenticated besitzen direkte Tabellenrechte. Keine CMS-RPCs direkt für diese Rollen ausführbar. Alle drei Buckets privat; keine Client-Storage-Policies. Die fehlenden Client-Policies sind beabsichtigt, da die Edge Function mit aktuellen Profil-, Sitzungs- und Modulrechten vermittelt.
- Edge Function prüft validierten Token, Sitzung, aktive Konten und Rechte bei jeder Anfrage; Service- und GitHub-Schlüssel bleiben serverseitig. Veröffentlichung mit Pfad-Allowlist, fachlicher Prüfung, Versionsvergleich, transaktionaler Reservierung und nicht-forciertem Git-Commit.
- Supabase Advisor meldet keine weiteren Security-Fehler, aber die Prüfung geleakter Passwörter ist deaktiviert. Sie ist laut [Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) ab Pro verfügbar. Im vereinbarten Free-Tarif bleibt dies eine dokumentierte Grenze, kein automatisches Upgrade. Niemals mehrfach verwendete Passwörter wählen; mindestens 12 Zeichen bei CMS-Passwortwechsel.
- Abhängigkeiten über `npm audit` prüfen; für v1.0.0 wurden Supabase JS, YAML (Browser und Edge Function) und Vite gezielt aktualisiert; erneuter npm-Audit (einschließlich Entwicklungsabhängigkeiten) meldete 0 bekannte Schwachstellen. Sicherheitsprüfung ist keine externe Penetrationsprüfung; keine Garantie für vollständige Fehlerfreiheit.
- Keine produktiven Testdaten, Medien, Konten oder Entwürfe für die Abschlussprüfung verändern. Fachliche Abnahme der produktiven Einzel- und Sammelveröffentlichung erfolgte am 19.12.2026, Galerie- und weitere Funktionstests am 20.12.2026.

## Störungen
- Bei fehlender Verbindung: CMS-Deployment, custom domain/HTTPS, Projektstatus, Browser-Netzwerk und Edge Function prüfen. Keine echten Schlüssel/Passwörter in Tickets, Screenshots oder Chat.
- Bei unklarem Veröffentlichungsstatus keine zweite Veröffentlichung auslösen. Commit und Live-Stand der Vereinsseite anhand von Actions und cms-stand.json vergleichen. Gegebenenfalls serverseitigen Live-Schalter deaktivieren und erst nach Abgleich wieder freigeben. Änderungen am Schalter durch die Administration dokumentieren.
- Bei veröffentlichten Fehlern zuerst neue Korrektur als Entwurf vorbereiten. Eine technische Wiederherstellung einzelner Git-Commits ist möglich, aber ausstehende Entwürfe und abgeleitete Website-Daten müssen anschließend geprüft werden. Keine Force-Pushes. Historische Git-Dateien und externe Kopien bleiben bei Medienlöschung erhalten.
- Vor Änderungen an Auth, Datenbank oder Produktionskonfiguration Sicherung und Wiederanlaufplan erstellen. Website-/CMS-Repository getrennt sichern (Git-Historie); private Entwürfe, Nutzerzuordnungen, Audit, Upload-Metadaten und Storage separat nach der verfügbaren Supabase-Sicherungsfunktion sichern. **Restore-Funktion im CMS und ein getesteter vollständiger Disaster-Recovery-Ablauf sind nicht Bestandteil von v1.0.0.** Sicherungen vertraulich aufbewahren und in isolierter Umgebung testen.

## Future Improvements (kein Bestandteil der Abnahme)
- Wiederherstellung früherer Inhaltsversionen im CMS und erprobte Sicherungs-/Wiederherstellungsverfahren.
- Redaktioneller Editor näher an eine echte WYSIWYG-Seite; die derzeitige visuelle Arbeitsfläche ist eine Annäherung.
- Bildbearbeitung, zusätzliche Komfort- und mobile Optimierungen; mobile Grundfunktion ist der vereinbarte Umfang.
- OCR für weitere Screenshot-Formate verbessern, weiterhin stets manuell bestätigen; ggf. alternative Importquellen bei Änderungen der Datenverfügbarkeit.
- Bei Bedarf geplante Veröffentlichungen, automatische Quellenlinkpflege, weitergehende Tests und Performanceoptimierung (großer JavaScript-Bundle).
- Passwortschutz/MFA im CMS und weitere Sicherheitsmaßnahmen nach Bedarf und verfügbarem Tarif prüfen.

## Aktualisierungen
Kleine, gezielte Änderungen mit automatisierter Regression, Browser-/SQL-Tests und geprüftem Live-Deployment. Vor Backend-Updates API-Kompatibilität sicherstellen; Migrationen nur versioniert. Die Versionsnummer steht zentral in package.json, package-lock.json wird mitgeführt. Keine Vereinsinhalte durch ein CMS-Update veröffentlichen.
