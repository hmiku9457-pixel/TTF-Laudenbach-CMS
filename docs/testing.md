# Teststrategie
- CI: TypeScript, Build, original Sportparser-Tests, Tests der Schema- und Demo-Logik.
- Lokaler Demo-Modus: nur synthetische Daten, kein Produktionsschreibzugriff; Entwurf und simulierte Veröffentlichung getrennt prüfen.
- Supabase: RLS und Grants, anonym/gesperrt/falsche Rolle, Rechteentzug, Versionskonflikt, Storage, Passwortwechsel und E-Mail/Passwort-Anmeldung ohne öffentliche Registrierung oder GitHub-Login.
- GitHub: Testrepository, konkurrierende Änderungen, veraltete Basis, Fehler nach Commit, laufende Importjobs, Deploymentstatus, Rollback.
- Fachabnahme: alle .pages.yml-Feldtypen, bestehender News-Markdown-Roundtrip, Medien & Navigation, alle sieben Mannschaften, Terminänderungen, gemeinsam genutzte Ligatabelle, Ranglistenspieler.
- Keine produktive Migration vor erfolgreichen Integrationstests. 
