import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AppSettings, MinijobData, WorkEntry } from "../src/types";

interface Env {
  DB: D1Database;
  ACCESS_TEAM_URL: string;
  ACCESS_AUD: string;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ── Zugriff ──────────────────────────────────────────────────────────────────

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Lässt nur Anfragen durch, die Cloudflare Access für genau diese App signiert hat. */
async function requireAccess(request: Request, env: Env) {
  if (!env.ACCESS_TEAM_URL || !env.ACCESS_AUD) throw new HttpError(503, "ACCESS_FEHLT");
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new HttpError(401, "NICHT_ANGEMELDET");
  keys ??= createRemoteJWKSet(new URL("/cdn-cgi/access/certs", env.ACCESS_TEAM_URL));
  try {
    await jwtVerify(token, keys, { issuer: env.ACCESS_TEAM_URL, audience: env.ACCESS_AUD, algorithms: ["RS256"] });
  } catch (err) {
    console.error("Access-Token abgelehnt:", err);
    throw new HttpError(401, "NICHT_ANGEMELDET");
  }
}

// ── Prüfen der Eingaben ──────────────────────────────────────────────────────

const isNumber = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;
const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

function parseEntry(raw: unknown): WorkEntry {
  const e = (raw ?? {}) as Partial<WorkEntry>;
  if (!isDate(e.date) || !isTime(e.start) || !isTime(e.end) || !isNumber(e.pauseMin, 0, 1440) || !isNumber(e.hours, 0, 24) || !isNumber(e.earnings, 0, 100_000)) {
    throw new HttpError(400, "Ungültiger Eintrag");
  }
  return { date: e.date, start: e.start, end: e.end, pauseMin: e.pauseMin, hours: e.hours, earnings: e.earnings };
}

function parseSettings(raw: unknown): AppSettings {
  const s = (raw ?? {}) as Partial<AppSettings>;
  if (!isNumber(s.hourlyRate, 0.01, 10_000) || !isNumber(s.minijobLimit, 0.01, 1_000_000)) throw new HttpError(400, "Ungültige Einstellungen");
  return { hourlyRate: s.hourlyRate, minijobLimit: s.minijobLimit };
}

// ── Datenbank ────────────────────────────────────────────────────────────────

let schemaReady = false;

async function ensureSchema(db: D1Database) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS entries (
      date TEXT PRIMARY KEY, start_time TEXT NOT NULL, end_time TEXT NOT NULL,
      pause_min REAL NOT NULL, hours REAL NOT NULL, earnings REAL NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1), hourly_rate REAL NOT NULL, minijob_limit REAL NOT NULL)`),
    db.prepare("INSERT OR IGNORE INTO settings VALUES (1, 13.9, 603)"),
  ]);
  schemaReady = true;
}

async function readAll(db: D1Database): Promise<MinijobData> {
  const [entries, settings] = await db.batch([
    db.prepare("SELECT date, start_time AS start, end_time AS end, pause_min AS pauseMin, hours, earnings FROM entries ORDER BY date"),
    db.prepare("SELECT hourly_rate AS hourlyRate, minijob_limit AS minijobLimit FROM settings WHERE id = 1"),
  ]);
  return { entries: entries.results as WorkEntry[], settings: settings.results[0] as AppSettings };
}

/** Ein einziges Statement für beliebig viele Einträge. Vorhandene Tage werden ersetzt. */
const saveEntries = (db: D1Database, entries: WorkEntry[]) =>
  db.prepare(`INSERT OR REPLACE INTO entries
    SELECT value ->> 'date', value ->> 'start', value ->> 'end', value ->> 'pauseMin', value ->> 'hours', value ->> 'earnings'
    FROM json_each(?)`).bind(JSON.stringify(entries));

const saveSettings = (db: D1Database, s: AppSettings) =>
  db.prepare("UPDATE settings SET hourly_rate = ?, minijob_limit = ? WHERE id = 1").bind(s.hourlyRate, s.minijobLimit);

// ── API: jede Antwort enthält den kompletten aktuellen Stand ─────────────────

async function body(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Ungültiges JSON");
  }
}

// Schreiben nur per PUT und DELETE: Fremde Seiten können das im Browser nicht ohne CORS-Freigabe auslösen.
async function handle(request: Request, env: Env): Promise<MinijobData> {
  await requireAccess(request, env);
  await ensureSchema(env.DB);
  const route = `${request.method} ${new URL(request.url).pathname}`;

  if (route === "GET /api/data") {
    // nur lesen
  } else if (route === "PUT /api/entry") {
    await saveEntries(env.DB, [parseEntry(await body(request))]).run();
  } else if (route.startsWith("DELETE /api/entry/")) {
    await env.DB.prepare("DELETE FROM entries WHERE date = ?").bind(route.slice("DELETE /api/entry/".length)).run();
  } else if (route === "PUT /api/settings") {
    await saveSettings(env.DB, parseSettings(await body(request))).run();
  } else if (route === "PUT /api/import") {
    const raw = (await body(request)) as Partial<MinijobData> | null;
    if (!Array.isArray(raw?.entries) || raw.entries.length > 5000) throw new HttpError(400, "Ungültiger Import");
    await env.DB.batch([saveEntries(env.DB, raw.entries.map(parseEntry)), saveSettings(env.DB, parseSettings(raw.settings))]);
  } else {
    throw new HttpError(404, "Nicht gefunden");
  }
  return readAll(env.DB);
}

export default {
  async fetch(request, env) {
    const headers = { "Cache-Control": "no-store" };
    try {
      return Response.json(await handle(request, env), { headers });
    } catch (err) {
      if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status, headers });
      console.error(err);
      return Response.json({ error: "Serverfehler" }, { status: 500, headers });
    }
  },
} satisfies ExportedHandler<Env>;
