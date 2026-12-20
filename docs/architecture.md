# Architektur und Entscheidungen (v1.0)
Ursprüngliche Entscheidungen vom 05.12.2026, aktualisiert für v1.0.0 am 20.12.2026. Abgestimmt: eigenständiges CMS, getrenntes Speichern/Publizieren, individuell konfigurierbare Rollen, cms.ttf-laudenbach.de. Kein zusätzlicher SMTP-Dienst. Dedizierter Supabase-Account.
- Öffentliches Frontend auf GitHub Pages; Login und Rechte serverseitig, niemals nur im Browser.
- React/TypeScript/Vite, generisches Formularschema aus der bestehenden .pages.yml, individuelle Sportmodule.
- GitHub TTF-Laudenbach bleibt Quelle veröffentlichter Inhalte. Bestehende Python-Generatoren und GitHub Actions bleiben intakt; keine direkten Änderungen der generierten Dateien.
- Supabase für Auth, private Entwürfe, temporäre Medien, Rollen, Audit und Veröffentlichungsaufträge. CMS-Anmeldung ausschließlich mit E-Mail-Adresse und Passwort (Entscheidung 19.12.2026), keine GitHub-OAuth-Anmeldung. Separate GitHub App ausschließlich serverseitig für Repository-Zugriff. Keine GitHub-Zugangstokens oder Secrets im Frontend.
- Entwurf speichern -> prüfen -> veröffentlichen (Recht) -> atomarer Git-Commit -> Import/Build -> Live-Commit prüfen. Konflikte mit automatischem Datenabgleich stoppen; keine Force-Pushes. Entwürfe bleiben bis zur expliziten Veröffentlichung privat; keine zeitgesteuerte Veröffentlichung in v1.0.0. News unterstützen ein optionales Enddatum.
- RLS, deny by default, aktuelle Rollen/Profilstatus serverseitig bei jeder Aktion, Pfad-Allowlist und fachliche Validierung. Admin-Passwortreset nach Identitätsprüfung; initiales Passwort ändern; kein öffentlicher Registrierungsworkflow.
- Funktionale Migration und UI-Pakete abgeschlossen; reguläre Wartung folgt ab v1.0.0.
- Live-Veröffentlichung nach kontrollierter Abnahme freigegeben. CMS-Deployment und redaktionelle Veröffentlichung sind weiterhin getrennt. Demo darf keine Produktionsdaten schreiben. Demo nur mit synthetischen Daten und ausdrücklicher Kennzeichnung.
