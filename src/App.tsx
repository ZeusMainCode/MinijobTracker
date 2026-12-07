import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, deleteEntry, exportFile, importData, loadData, readExport, saveEntry, saveSettings } from "./storage";
import type { MinijobData } from "./types";
import { todayISO } from "./utils";
import CalendarView from "./components/CalendarView";
import EntryForm from "./components/EntryForm";
import SettingsModal from "./components/SettingsModal";
import TableView from "./components/TableView";
import "./App.css";

type Problem = ApiError["kind"];
const problemOf = (err: unknown): Problem => (err instanceof ApiError ? err.kind : "other");

export default function App() {
  const [data, setData] = useState<MinijobData | null>(null);
  const [loadProblem, setLoadProblem] = useState<Problem | null>(null);
  const [saveProblem, setSaveProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(0);
  const [tab, setTab] = useState<"calendar" | "table">("calendar");
  const [showSettings, setShowSettings] = useState(false);
  const [entryDate, setEntryDate] = useState<string | null>(null);
  const [dark, setDark] = useState(() => localStorage.getItem("theme") === "dark");
  const queue = useRef<Promise<unknown>>(Promise.resolve()); // immer nur ein Zugriff gleichzeitig

  useEffect(() => { document.documentElement.setAttribute("data-theme", dark ? "dark" : ""); }, [dark]);

  const load = useCallback(() => {
    queue.current = queue.current
      .then(loadData)
      .then((d) => { setData(d); setLoadProblem(null); })
      .catch((err) => { console.error(err); setLoadProblem(problemOf(err)); });
  }, []);

  // Beim Öffnen und bei jeder Rückkehr in den Tab den aktuellen Stand holen
  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  // Nicht schließen lassen, solange noch gespeichert wird
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);

  /** Dialoge schließen erst nach erfolgreichem Speichern, damit keine Eingabe verloren geht. */
  function change(save: () => Promise<MinijobData>, onDone?: () => void) {
    setSaving((n) => n + 1);
    setSaveProblem(null);
    queue.current = queue.current
      .then(save)
      .then((d) => { setData(d); onDone?.(); })
      .catch((err) => { console.error(err); setSaveProblem(problemOf(err)); })
      .finally(() => setSaving((n) => n - 1));
  }

  const removeEntry = (date: string) => change(() => deleteEntry(date), () => setEntryDate(null));

  async function handleImport(file: File) {
    let imported: MinijobData;
    try {
      imported = await readExport(file);
    } catch {
      alert("Das ist kein Export aus dem Tracker oder dem Workspace.");
      return;
    }
    if (confirm(`${imported.entries.length} Einträge importieren? Tage, die es schon gibt, werden ersetzt. Stundenlohn und Grenze werden übernommen.`)) {
      change(() => importData(imported), () => setShowSettings(false));
    }
  }

  function toggleDark() {
    localStorage.setItem("theme", dark ? "light" : "dark");
    setDark(!dark);
  }

  if (!data) {
    if (!loadProblem) return <div className="app-loading">Daten werden geladen…</div>;
    return (
      <div className="app-loading load-failed">
        <p>{{
          login: "Du bist nicht angemeldet.",
          setup: "Der Zugriffsschutz ist noch nicht eingerichtet. Bis dahin bleibt der Tracker gesperrt.",
          other: "Deine Daten konnten nicht geladen werden.",
        }[loadProblem]}</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>{loadProblem === "login" ? "Anmelden" : "Erneut versuchen"}</button>
      </div>
    );
  }

  return (
    <div className="tracker">
      <header className="topbar">
        <h1 className="topbar-title">Minijob Tracker</h1>
        <div className="topbar-right">
          <button className="btn btn-ghost btn-sm" onClick={toggleDark} aria-label={dark ? "Heller Modus" : "Dunkler Modus"}>{dark ? "☀️" : "🌙"}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowSettings(true)} aria-label="Einstellungen">⚙️</button>
          <a className="btn btn-ghost btn-sm" href="/cdn-cgi/access/logout">Abmelden</a>
        </div>
      </header>

      <nav className="tab-nav">
        <button className={`tab-btn ${tab === "calendar" ? "active" : ""}`} onClick={() => setTab("calendar")}>Kalender</button>
        <button className={`tab-btn ${tab === "table" ? "active" : ""}`} onClick={() => setTab("table")}>Tabelle</button>
        <button className="btn btn-primary btn-sm new-entry" onClick={() => setEntryDate(todayISO())}>+ Eintrag</button>
      </nav>

      <main className="app-main">
        {loadProblem && <p className="form-error">{loadProblem === "login" ? "Deine Anmeldung ist abgelaufen. Lade die Seite neu." : "Keine Verbindung. Du siehst vielleicht nicht den neuesten Stand."}</p>}
        {tab === "calendar"
          ? <CalendarView entries={data.entries} onDayClick={setEntryDate} />
          : <TableView settings={data.settings} entries={data.entries} onEdit={setEntryDate} onDelete={removeEntry} />}
      </main>

      {showSettings && (
        <SettingsModal
          settings={data.settings}
          onSave={(settings) => change(() => saveSettings(settings), () => setShowSettings(false))}
          onClose={() => setShowSettings(false)}
          onExport={() => exportFile(data)}
          onImport={handleImport}
        />
      )}
      {entryDate !== null && (
        <div className="modal-backdrop" onClick={() => setEntryDate(null)}>
          <div className="modal modal-entry" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close entry-close" aria-label="Schließen" onClick={() => setEntryDate(null)}>✕</button>
            <EntryForm
              key={entryDate}
              settings={data.settings}
              entries={data.entries}
              onSave={(entry) => change(() => saveEntry(entry), () => setEntryDate(null))}
              onDelete={removeEntry}
              prefillDate={entryDate}
              isModal
            />
          </div>
        </div>
      )}
      {(saving > 0 || saveProblem) && (
        <p className={`status ${saveProblem ? "failed" : ""}`} role="status">
          {!saveProblem ? "Wird gespeichert…"
            : saveProblem === "login" ? "Nicht gespeichert: Deine Anmeldung ist abgelaufen. Lade die Seite neu."
            : "Nicht gespeichert. Versuch es noch mal."}
        </p>
      )}
    </div>
  );
}
