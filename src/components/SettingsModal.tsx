import { useState } from "react";
import type { AppSettings } from "../types";

interface Props {
  settings: AppSettings;
  onSave: (s: AppSettings) => void;
  onClose: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

export default function SettingsModal({ settings, onSave, onClose, onExport, onImport }: Props) {
  const [rate, setRate] = useState(String(settings.hourlyRate).replace(".", ","));
  const [limit, setLimit] = useState(String(settings.minijobLimit).replace(".", ","));
  const [err, setErr] = useState("");

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const r = parseFloat(rate.replace(",", "."));
    const l = parseFloat(limit.replace(",", "."));
    if (!(r > 0) || !(l > 0)) { setErr("Bitte gültige positive Zahlen eingeben."); return; }
    onSave({ hourlyRate: r, minijobLimit: l });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={apply}>
        <h2 className="modal-title">Einstellungen</h2>
        <label className="form-label">
          Stundenlohn (€/h)
          <input className="form-input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
        </label>
        <label className="form-label" style={{ marginTop: "1rem" }}>
          Minijob-Grenze (€/Monat)
          <input className="form-input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
        <p className="hint">Der neue Stundenlohn gilt für neue und geänderte Einträge.</p>
        {err && <p className="form-error">{err}</p>}
        <div className="modal-actions">
          <button className="btn btn-primary">Speichern</button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
        </div>
        <div className="modal-actions backup">
          <button type="button" className="btn btn-ghost" onClick={onExport}>Exportieren</button>
          <label className="btn btn-ghost">
            Importieren
            <input type="file" accept=".json,application/json" className="file-input"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onImport(f); }} />
          </label>
        </div>
      </form>
    </div>
  );
}
