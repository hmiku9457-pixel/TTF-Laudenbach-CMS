# SQL-Entwurf
Nicht als Migration ausgeführt. Supabase CLI und Projekt fehlen. Erst lokale Testinstanz und CLI-Migration anlegen, dann prüfen und übertragen.
Alle CMS-Tabellen sind ausschließlich Service-Role-zugänglich, RLS ist aktiviert. Keine Browser-Policies. Die erste API ist nur GET /me, es existiert noch keine Schreibfunktion. Storage-Buckets privat.
Initialer Admin nach überprüfter Kontoanlage in auth.users: via SQL Editor die konkrete UUID in profiles eintragen (active=true, must_change_password=false), anschließend user_roles mit role code admin verknüpfen. Keine Benutzer-IDs aus untrusted Eingaben verwenden. Keine Passwörter in SQL oder Repository.
Team-spezifische Rechte sind noch nicht implementiert: derzeit nur Modulrechte. Passwortwechsel muss als vollständiger serverseitiger Workflow implementiert werden, bevor temporäre Passwörter produktiv genutzt werden.
