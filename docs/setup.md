# Einrichtung (noch nicht ausgeführt)
1. Supabase Free in separater Organisation/Account, EU-Region. Projekt-Ref, URL und Publishable Key ermitteln. Keine Secrets in Chat, GitHub oder VITE_-Variablen.
2. GitHub Pages im CMS-Repository unter Settings > Pages > Source: GitHub Actions aktivieren. Vorerst Standardadresse. Erst nach Einrichtung eigene Domain cms.ttf-laudenbach.de, CNAME cms -> hmiku9457-pixel.github.io und HTTPS.
3. Repository Variables VITE_SUPABASE_URL und VITE_SUPABASE_PUBLISHABLE_KEY setzen. Diese sind öffentlich; niemals Service-Key dort eintragen.
4. Supabase CLI und lokales Testprojekt einrichten. SQL-Entwurf prüfen, lokal testen, Migration mit CLI erzeugen; erst danach auf neues Projekt anwenden. RLS/Storage/Anonymzugriff prüfen.
5. Auth: öffentliche Registrierung deaktivieren; GitHub OAuth App konfigurieren (Callback aus Supabase übernehmen). Site URL und exakte Redirect URLs für CMS / lokale Entwicklung. Mail-Konten administrativ anlegen, keine SMTP-Abhängigkeit, Passwortreset administrativ.
6. Initialen Admin in Auth anlegen und serverseitig freischalten. Keine Demo-Rolle im produktiven Backend.
7. Separate GitHub App nur auf Webseiten-Repository installieren, benötigte Contents Read/Write, Actions Read (ggf. weitere eng begrenzt). Private Key ausschließlich Supabase Secrets. Erst Test-Repository anbinden; produktive Schreibfunktion bis Abnahme deaktiviert.
8. Supabase Edge Functions und Veröffentlichungsscheduler einrichten; API-Tests und Deployment verifizieren. 

**Aktueller Blocker:** GitHub Actions Build und Tests erfolgreich, configure-pages meldet 404: Pages-Website noch nicht aktiviert. Aktivierung unter https://github.com/hmiku9457-pixel/TTF-Laudenbach-CMS/settings/pages erforderlich, anschließend CMS Pages Workflow erneut starten.
