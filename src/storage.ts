import { supabase } from "./lib/supabase";
import type { AppSettings, MinijobData, WorkEntry } from "./types";

// Die Zeile in user_data gehört auch dem Workspace (Todos, Notizen, …).
// Deshalb wird vor jedem Speichern der aktuelle Stand gelesen und nur der Minijob-Teil geändert.
type Row = Record<string, unknown> & { settings?: Partial<AppSettings>; entries?: WorkEntry[] };

async function readRow(): Promise<{ userId: string; row: Row }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Nicht angemeldet");
  const userId = session.user.id;
  const { data, error } = await supabase.from("user_data").select("data").eq("user_id", userId).maybeSingle();
  // Bei Fehlern nie mit leeren Daten weitermachen, sonst überschreibt das nächste Speichern alles.
  if (error) throw error;
  return { userId, row: (data?.data ?? {}) as Row };
}

export function toMinijob(raw: unknown): MinijobData {
  const row = (raw ?? {}) as Row;
  return {
    settings: {
      hourlyRate: row.settings?.hourlyRate ?? 13.9,
      minijobLimit: row.settings?.minijobLimit ?? 603,
    },
    entries: Array.isArray(row.entries) ? row.entries : [],
  };
}

export async function loadMinijob(): Promise<MinijobData> {
  return toMinijob((await readRow()).row);
}

/** Wendet eine Änderung auf den aktuellen Stand in Supabase an und gibt das Ergebnis zurück. */
export async function changeMinijob(change: (d: MinijobData) => MinijobData): Promise<MinijobData> {
  const { userId, row } = await readRow();
  const next = change(toMinijob(row));
  const { error } = await supabase.from("user_data").upsert({
    user_id: userId,
    data: { ...row, settings: { ...row.settings, ...next.settings }, entries: next.entries },
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  return next;
}
