import { useCallback, useEffect, useRef, useState } from "react";
import { changeMinijob, loadMinijob } from "./storage";
import type { MinijobData } from "./types";
import { todayISO } from "./utils";
import { supabase } from "./lib/supabase";
import CalendarView from "./components/CalendarView";
import EntryForm from "./components/EntryForm";
import LoginScreen from "./components/LoginScreen";
import SetPasswordScreen from "./components/SetPasswordScreen";
import SettingsModal from "./components/SettingsModal";
import TableView from "./components/TableView";
import "./App.css";

// Lesen, bevor Supabase den Hash leert
const needsPassword = /type=(invite|recovery)/.test(window.location.hash);

export default function App() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined); // undefined = noch unklar
  const [passwordPending, setPasswordPending] = useState(needsPassword);
  const [dark, setDark] = useState(() => localStorage.getItem("theme") === "dark");

  useEffect(() => { document.documentElement.setAttribute("data-theme", dark ? "dark" : ""); }, [dark]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  function toggleDark() {
    localStorage.setItem("theme", dark ? "light" : "dark");
    setDark(!dark);
  }

  if (userId === undefined) return <div className="app-loading">Wird geladen…</div>;
  if (userId === null) return <LoginScreen />;
  if (passwordPending) return <SetPasswordScreen onDone={() => setPasswordPending(false)} />;
  return <Tracker key={userId} dark={dark} toggleDark={toggleDark} />;
}

function Tracker({ dark, toggleDark }: { dark: boolean; toggleDark: () => void }) {
  const [data, setData] = useState<MinijobData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const [tab, setTab] = useState<"calendar" | "table">("calendar");
  const [showSettings, setShowSettings] = useState(false);
  const [entryDate, setEntryDate] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve()); // immer nur ein Zugriff gleichzeitig

  const load = useCallback(() => {
    queue.current = queue.current
      .then(loadMinijob)
      .then((d) => { setData(d); setLoadFailed(false); })
      .catch((err) => { console.error(err); setLoadFailed(true); });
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
  function change(fn: (d: MinijobData) => MinijobData, onDone?: () => void) {
    setSaving((n) => n + 1);
    setSaveFailed(false);
    queue.current = queue.current
      .then(() => changeMinijob(fn))
      .then((d) => { setData(d); onDone?.(); })
      .catch((err) => { console.error(err); setSaveFailed(true); })
      .finally(() => setSaving((n) => n - 1));
  }

  const removeEntry = (date: string) => change((d) => ({ ...d, entries: d.entries.filter((e) => e.date !== date) }), () => setEntryDate(null));

  if (!data) {
    if (!loadFailed) return <div className="app-loading">Daten werden geladen…</div>;
    return (
      <div className="app-loading load-failed">
        <p>Deine Daten konnten nicht geladen werden.</p>
        <button className="btn btn-primary" onClick={load}>Erneut versuchen</button>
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
          <button className="btn btn-ghost btn-sm" onClick={() => supabase.auth.signOut({ scope: "local" })}>Abmelden</button>
        </div>
      </header>

      <nav className="tab-nav">
        <button className={`tab-btn ${tab === "calendar" ? "active" : ""}`} onClick={() => setTab("calendar")}>Kalender</button>
        <button className={`tab-btn ${tab === "table" ? "active" : ""}`} onClick={() => setTab("table")}>Tabelle</button>
        <button className="btn btn-primary btn-sm new-entry" onClick={() => setEntryDate(todayISO())}>+ Eintrag</button>
      </nav>

      <main className="app-main">
        {loadFailed && <p className="form-error">Keine Verbindung. Du siehst vielleicht nicht den neuesten Stand.</p>}
        {tab === "calendar"
          ? <CalendarView entries={data.entries} onDayClick={setEntryDate} />
          : <TableView settings={data.settings} entries={data.entries} onEdit={setEntryDate} onDelete={removeEntry} />}
      </main>

      {showSettings && (
        <SettingsModal
          settings={data.settings}
          onSave={(settings) => change((d) => ({ ...d, settings }), () => setShowSettings(false))}
          onClose={() => setShowSettings(false)}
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
              onSave={(entry) => change(
                (d) => ({ ...d, entries: [...d.entries.filter((e) => e.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date)) }),
                () => setEntryDate(null),
              )}
              onDelete={removeEntry}
              prefillDate={entryDate}
              isModal
            />
          </div>
        </div>
      )}
      {(saving > 0 || saveFailed) && (
        <p className={`status ${saveFailed ? "failed" : ""}`} role="status">
          {saveFailed ? "Nicht gespeichert. Prüf deine Verbindung und versuch es noch mal." : "Wird gespeichert…"}
        </p>
      )}
    </div>
  );
}
