# Minijob Tracker

Läuft auf https://minijob.janwalcker.de. Jeder Push auf `main` wird von Cloudflare Workers Builds gebaut und veröffentlicht.

Login und Daten kommen aus demselben Supabase-Projekt wie der Workspace (Tabelle `user_data`). Geändert werden nur die Arbeitseinträge, der Stundenlohn und die Minijob-Grenze.

## Cloudflare

| Einstellung | Wert |
| --- | --- |
| Worker-Name | `minijob-tracker` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build-Variablen | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |

## Lokal

`.env.example` nach `.env` kopieren, ausfüllen, dann `npm install` und `npm run dev`.
