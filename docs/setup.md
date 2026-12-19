# Einrichtung (teilweise ausgeführt)
1. [Erledigt] Supabase Free in separater Organisation/Account, Frankfurt (eu-central-1), Projekt-Ref `cwrsupgyjmribmthcvoz`. Projekt-Ref, URL und Publishable Key ermitteln. Keine Secrets in Chat, GitHub oder VITE_-Variablen.
2. [Erledigt, ohne Custom Domain] GitHub Pages im CMS-Repository unter Settings > Pages > Source: GitHub Actions aktivieren. Vorerst Standardadresse. Erst nach Einrichtung eigene Domain cms.ttf-laudenbach.de, CNAME cms -> hmiku9457-pixel.github.io und HTTPS.
3. [Erledigt, erneuter Build wird geprüft] Repository Variables VITE_SUPABASE_URL und VITE_SUPABASE_PUBLISHABLE_KEY setzen. Diese sind öffentlich; niemals Service-Key dort eintragen.
4. [Erledigt für die Erstinstallation] Isolierte SQL-Vertragstests waren erfolgreich; die Migrationen `cms_initial_schema` und `cms_foreign_key_indexes` wurden über Supabase angewendet und mit ihren tatsächlichen Versionsnummern in `supabase/migrations/` dokumentiert. RLS, Grants, private Storage-Buckets und deaktivierte produktive Schreibzugriffe wurden auf dem echten Projekt geprüft. Auth- und Runtime-Integrationstests folgen.
5. Auth: öffentliche Registrierung deaktivieren; GitHub OAuth App konfigurieren (Callback aus Supabase übernehmen). Site URL und exakte Redirect URLs für CMS / lokale Entwicklung. Mail-Konten administrativ anlegen, keine SMTP-Abhängigkeit, Passwortreset administrativ.
6. Initialen Admin in Auth anlegen und serverseitig freischalten. Keine Demo-Rolle im produktiven Backend.
7. Separate GitHub App nur auf Webseiten-Repository installieren, benötigte Contents Read/Write, Actions Read (ggf. weitere eng begrenzt). Private Key ausschließlich Supabase Secrets. Erst Test-Repository anbinden; produktive Schreibfunktion bis Abnahme deaktiviert.
8. Supabase Edge Functions und Veröffentlichungsscheduler einrichten; API-Tests und Deployment verifizieren. 

**Aktueller Stand:** Pages-Deployment erfolgreich: https://hmiku9457-pixel.github.io/TTF-Laudenbach-CMS/. Datenbankgrundlage eingerichtet; Repository-Variables gesetzt. `cms-api` v1 ist in Frankfurt deployed (JWT-Prüfung aktiv); Auth-Konfiguration, echte Logins, GitHub-Anbindung und Scheduler stehen aus.
