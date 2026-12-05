# Bestandsaufnahme
Quelle: hmiku9457-pixel/TTF-Laudenbach, main, Stand 05.12.2026.
Die unveränderte Quellkonfiguration ist in src/schemas/pages-cms.yml archiviert, keine dynamisch nachgeladenen Formulardefinitionen aus untrusted Quellen.
## Redaktion
- News: content/news/*.md, YAML Frontmatter, stabile Dateinamen, publish_at, title, summary, image, image_alt, sections (text, two_columns, event, divider, spacer).
- Galerie: content/site/albums.json, assets/images/gallery/, Mehrfachupload, Sortierung.
- Navigation: content/site/navigation.json; Hauptnavigation, Footer.
- Seiten: club, training, membership, sponsors, documents, legal, newsletter, settings, page_blocks, layouts, content/custom-pages/.
- Links: content/site/links.json, Mannschaften: content/site/teams.json.
- Medien: assets/images/news, assets/images/site, assets/images/gallery, pages/dokumente.
## Sport
- Originalparser unter assets/js/features/screenshot-import.mjs und ranglisten-import.mjs; Originaltests unter tests/.
- Sportimport-Eingang: content/screenshot-import/aktuell.json, Workflow screenshot-import.yml, Python import_screenshot_data.py.
- Ranglisten-Eingang: content/ranglisten-import/aktuell.json, Workflow ranglisten-screenshot-import.yml, Python import_ranglisten_screenshot.py.
- Payloadformat ggf. JSON-Wrapper gemäß .pages.yml und Importskripten; nicht raten. Bestehende Save-Bridge wird NICHT übernommen (Pages CMS OAuth entfällt).
- Spiele/Tabellen aus assets/data/spiele*.json, tabelle*.json. Herren II/III teilen Tabelle.
- Ranglistenabgleich: assets/data/ranglistenImportStatus.json; nur tatsächlich eingesetzte Erwachsene, keine Doppelzählung.
- Täglicher ChatGPT-Datenabgleich schreibt content/assistant-import/aktuell.json. Workflows serialisieren Repository-Schreiber, keine Force-Pushes. Für manuelle Eingänge erst vorherigen Importabschluss prüfen.
- Link Management zunächst Quellenübersicht; automatischer Linkchecker später.
## Abnahme
Original-Parser-Tests laufen ohne Netzwerk. UI-Portierung, echte Datenaufnahme, genaue Serialisierung, Rich-Text-Roundtrip, Upload, produktive Auth und Workflows separat testen. Original-Dokumentation in docs/legacy/ als Referenz, nicht als neue Betriebsanweisung.
