import type { AppSettings, MinijobData, WorkEntry } from "./types";
import { todayISO } from "./utils";

export class ApiError extends Error {
  kind: "login" | "setup" | "other";
  constructor(kind: ApiError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

async function api(method: string, path: string, body?: unknown): Promise<MinijobData> {
  const res = await fetch(`/api/${path}`, {
    method,
    redirect: "manual", // Abgelaufene Anmeldung: Access leitet zur Login-Seite um
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403) throw new ApiError("login", "Nicht angemeldet");
  if (res.status === 503) throw new ApiError("setup", "Cloudflare Access fehlt");
  if (!res.ok) throw new ApiError("other", `Fehler ${res.status}`);
  return res.json();
}

export const loadData = () => api("GET", "data");
export const saveEntry = (entry: WorkEntry) => api("PUT", "entry", entry);
export const deleteEntry = (date: string) => api("DELETE", `entry/${date}`);
export const saveSettings = (settings: AppSettings) => api("PUT", "settings", settings);
export const importData = (data: MinijobData) => api("PUT", "import", data);

export function exportFile(data: MinijobData) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `minijob-export-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Liest einen Export aus dem Tracker oder dem alten Workspace. Todos, Notizen usw. bleiben im Browser. */
export async function readExport(file: File): Promise<MinijobData> {
  const raw = JSON.parse(await file.text()) as Partial<MinijobData> | null;
  if (!Array.isArray(raw?.entries) || !raw.settings) throw new Error("Kein Export");
  const { hourlyRate, minijobLimit } = raw.settings;
  return { entries: raw.entries, settings: { hourlyRate, minijobLimit } };
}
