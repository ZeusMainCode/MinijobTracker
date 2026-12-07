# Minijob Tracker

Läuft auf https://minijob.janwalcker.de. Jeder Push auf `main` wird von Cloudflare Workers Builds gebaut und veröffentlicht.

- `src/`: React-App
- `worker/`: API unter `/api/*`
- Datenbank: Cloudflare D1, beim ersten Deploy automatisch in der EU angelegt. Die Tabellen legt der Worker selbst an.
- Login: Cloudflare Access. Der Worker prüft zusätzlich jedes Token (`ACCESS_TEAM_URL` und `ACCESS_AUD` in `wrangler.jsonc`).

Build command: `npm run build`, Deploy command: `npx wrangler deploy`. Build-Variablen sind nicht nötig.
