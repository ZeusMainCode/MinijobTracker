export interface WorkEntry {
  date: string; // YYYY-MM-DD
  start: string; // HH:MM
  end: string; // HH:MM
  pauseMin: number;
  hours: number;
  earnings: number;
}

export interface AppSettings {
  hourlyRate: number;
  minijobLimit: number;
}

export interface MinijobData {
  settings: AppSettings;
  entries: WorkEntry[];
}
