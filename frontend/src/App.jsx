import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

async function get(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Request failed");
  return res.json();
}

function Trace({ name, values, original, fs, peaks }) {
  const w = 1000, h = 110;
  const x = (i) => (i / (values.length - 1)) * w;
  const max = (original || values).reduce((m, v) => Math.max(m, Math.abs(v ?? 0)), 1.5);
  const y = (v) => h / 2 - (v / max) * (h / 2 - 4);
  const path = (list) => list.map((v, i) => v == null ? "" : `${i && list[i - 1] != null ? "L" : "M"}${x(i)},${y(v)}`).join("");
  const seconds = Math.round(values.length / fs);
  return (
    <div className="flex items-center border-b border-rose-200">
      <span className="w-12 shrink-0 text-center font-semibold">{name}</span>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-24 w-full min-w-[700px]">
        {Array.from({ length: seconds * 5 + 1 }, (_, i) => (
          <line key={i} x1={(i * w) / (seconds * 5)} x2={(i * w) / (seconds * 5)} y1="0" y2={h}
            stroke={i % 5 ? "#ffe4e6" : "#fda4af"} vectorEffect="non-scaling-stroke" />
        ))}
        {original && <path d={path(original)} fill="none" stroke="#38bdf8" vectorEffect="non-scaling-stroke" />}
        <path d={path(values)} fill="none" stroke="#111827" vectorEffect="non-scaling-stroke" />
        {peaks.map((p) => values[p] != null && <circle key={p} cx={x(p)} cy={y(values[p])} r="3" fill="#e11d48" />)}
      </svg>
    </div>
  );
}

function Picker({ info, onLoaded }) {
  const [source, setSource] = useState("physionet");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true); setError("");
    try {
      await get("/api/source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source })
      });
      onLoaded();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="mb-2 text-2xl font-bold text-teal-900">Choose ECG data API / source</h1>
      <p className="mb-5 text-slate-600">Connect to a remote dataset. ECG records are retrieved from PhysioNet when you open them; you do not need to select or download a dataset folder.</p>
      <label className="block rounded-lg border-2 border-teal-700 bg-teal-50 p-4">
        <span className="flex items-center gap-2 font-bold text-teal-950">
          <input type="radio" name="source" value="physionet" checked={source === "physionet"} onChange={() => setSource("physionet")} />
          PhysioNet — {info.name} v{info.version} (remote WFDB)
        </span>
        <span className="mt-2 block text-sm text-slate-700">Records are listed from the dataset’s own files when you connect.</span>
        <a className="mt-2 inline-block text-sm text-teal-800 underline" href={`https://physionet.org/content/${info.path}/`} target="_blank" rel="noreferrer">Dataset details</a>
      </label>
      <button onClick={run} disabled={busy} className="mt-4 rounded bg-teal-800 px-5 py-2 text-white disabled:opacity-40">
        {busy ? "Connecting to PhysioNet…" : "Connect and open dataset"}
      </button>
      {busy && <p className="mt-3 text-sm text-slate-600">Loading the dataset metadata. This may take a moment.</p>}
      {error && <p className="mt-3 rounded bg-red-100 p-3 text-red-800">{error}</p>}
    </main>
  );
}

function Root() {
  const [loaded, setLoaded] = useState(false);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { get("/api/dataset").then(setInfo).catch((e) => setError(e.message)); }, []);
  if (!info) return <p className="p-6">{error || "Loading…"}</p>;
  return loaded ? <App info={info} onChange={() => setLoaded(false)} /> : <Picker info={info} onLoaded={() => setLoaded(true)} />;
}

function AcquisitionPanel({ data }) {
  const a = data.acquisition;
  const seconds = a.duration_seconds;
  const duration = seconds == null ? "—" : `${seconds.toFixed(2)} s (${(seconds / 60).toFixed(2)} min)`;
  const rows = [
    ["Sampling frequency", `${a.sampling_frequency_hz} Hz`],
    ["ADC resolution", a.adc_resolution_bits?.map((v, i) => `${a.channels[i]}: ${v}-bit`).join(", ") || "Not supplied in header"],
    ["Number of channels", a.channel_count],
    ["Signal units", a.signal_units?.map((v, i) => `${a.channels[i]}: ${v}`).join(", ") || "Not supplied in header"],
    ["Recording duration", duration],
    ["Samples per channel", a.sample_count],
    ["Channel / lead names", a.channels.join(", ")],
    ["ADC gain", a.adc_gain?.map((v, i) => `${a.channels[i]}: ${v}`).join(", ") || "Not supplied"],
    ["Baseline", a.baseline?.map((v, i) => `${a.channels[i]}: ${v}`).join(", ") || "Not supplied"],
    ["Signal file", a.wfdb_signal_file],
    ["Header file", a.header_file],
    ["Data format", a.format],
    ["Dataset source", a.dataset_folder],
    ["Metadata table", a.metadata_file],
    ["Diagnostic mapping", a.diagnostic_mapping_file],
  ];
  return (
    <section className="mb-4 rounded-lg border border-sky-200 bg-sky-50 p-4">
      <div className="mb-3">
        <h2 className="text-lg font-bold text-sky-950">Data acquisition &amp; import details</h2>
        <p className="text-sm text-sky-900">Recording and source-file properties read from the dataset/WFDB header. These describe how the ECG was acquired and imported; they are not analysis results.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded border border-sky-100 bg-white p-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
            <div className="break-words text-sm font-medium text-slate-900">{value ?? "Not supplied"}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-600">Missing values are shown as “Not supplied”; the app does not infer acquisition settings that are absent from the recording header.</p>
    </section>
  );
}

const TABS = ["Acquisition", "Pre-filter QC", "Filtering", "Analytics", "Results"];
const COLS = [["lead", "Lead"], ["score", "Score"], ["missing", "Missing"], ["saturated", "Saturated"], ["clipped", "Clipped"], ["flat_s", "Flat (s)"], ["jumps", "Jumps"], ["peak_to_peak_mv", "P-P mV"], ["baseline_%", "Baseline %"], ["mains50_%", "50 Hz %"], ["mains60_%", "60 Hz %"], ["muscle_%", "HF %"]];
const START = { repair: "interpolate", max_gap_ms: 40, filters: [{ id: "butter", params: {} }] };

function Quality({ report }) {
  return (
    <div className="overflow-x-auto rounded border bg-white">
      <table className="w-full text-right text-sm">
        <thead><tr>{COLS.map(([k, label]) => <th key={k} className="p-2">{label}</th>)}<th className="p-2 text-left">Flags</th></tr></thead>
        <tbody>{report.leads.map((l) => (
          <tr key={l.lead} className={`border-t ${l.flags.length ? "bg-amber-50" : ""}`}>
            {COLS.map(([k]) => <td key={k} className="p-2">{l[k]}</td>)}
            <td className="p-2 text-left">{l.flags.join(", ") || "none"}</td>
          </tr>
        ))}</tbody>
      </table>
      {report.notes.map((n) => <p key={n} className="p-2 text-sm">{n}</p>)}
    </div>
  );
}

function Filtering({ catalog, config, setConfig, rec }) {
  const [draft, setDraft] = useState(config);
  const find = (id) => draft.filters.find((f) => f.id === id);
  const toggle = (id) => setDraft({ ...draft, filters: find(id) ? draft.filters.filter((f) => f.id !== id) : [...draft.filters, { id, params: {} }] });
  const edit = (id, key, v) => setDraft({ ...draft, filters: draft.filters.map((f) => f.id === id ? { id, params: { ...f.params, [key]: Number(v) } } : f) });
  const st = rec.filtering;
  const changed = JSON.stringify(draft) !== JSON.stringify(config);
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {catalog.map((c) => {
          const on = find(c.id);
          return (
            <div key={c.id} className={`rounded border p-2 ${on ? "border-teal-700 bg-teal-50" : "bg-white"}`}>
              <label className="flex gap-2 font-semibold"><input type="checkbox" checked={!!on} onChange={() => toggle(c.id)} />{c.name}</label>
              {on && Object.entries(c.params).map(([k, v]) => (
                <label key={k} className="mt-1 flex justify-between text-sm">{k.replace("_", " ")}
                  <input type="number" step="any" defaultValue={on.params[k] ?? v} onChange={(e) => e.target.value && edit(c.id, k, e.target.value)} className="w-24 rounded border px-1" />
                </label>
              ))}
            </div>
          );
        })}
      </div>
      <button onClick={() => setConfig(draft)} disabled={!changed} className="my-3 rounded bg-teal-800 px-4 py-2 text-white disabled:opacity-40">Apply filters</button>
      <div className="rounded border bg-white p-3 text-sm">
        <h2 className="text-base font-bold">Filter status (applied)</h2>
        <p>Selected: {config.filters.length}. Not selected: {catalog.length - config.filters.length}. Processing is zero-phase where the filter is linear.</p>
        <p>Frequencies passed (at or above −3 dB): {st.passed.join(", ") || "none"}</p>
        <p>Frequencies rejected: {st.rejected.join(", ") || "none"}</p>
        <ol className="list-decimal pl-5">{st.log.map((l) => (
          <li key={l.name} className={l.applied ? "" : "text-red-700"}>
            {l.name}: {Object.entries(l.params).map(([k, v]) => `${k} ${v}`).join(", ")}
            {l.taps && ` (${l.taps} taps used)`}{l.applied && !l.linear && " (non-linear, not in the response curve)"}{!l.applied && ` not applied: ${l.error}`}
          </li>
        ))}</ol>
        <svg viewBox="0 0 2000 600" preserveAspectRatio="none" className="mt-2 h-40 w-full border">
          <line x1="0" x2="2000" y1="30" y2="30" stroke="#94a3b8" strokeDasharray="8" />
          <polyline fill="none" stroke="#0f766e" strokeWidth="2" vectorEffect="non-scaling-stroke" points={st.response.map((v, i) => `${i},${-v * 10}`).join(" ")} />
        </svg>
        <p>Combined magnitude response, 0 to {rec.fs / 2} Hz, 0 to −60 dB.</p>
      </div>
    </>
  );
}

function save(rec, config) {
  const { original, signal, ...report } = rec;
  report.filtering = { ...report.filtering, response: undefined };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ config, ...report }, null, 2)], { type: "application/json" }));
  a.download = `ecg_${rec.ecg_id}_report.json`;
  a.click();
}

function App({ info, onChange }) {
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState({ total: 0, items: [] });
  const [id, setId] = useState(null);
  const [rec, setRec] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(TABS[0]);
  const [config, setConfig] = useState(START);
  const [catalog, setCatalog] = useState([]);
  const [lead, setLead] = useState("All");
  const [zoom, setZoom] = useState(1);
  const [overlay, setOverlay] = useState(true);

  useEffect(() => { get("/api/filters").then(setCatalog).catch((e) => setError(e.message)); }, []);
  useEffect(() => { get("/api/stats").then(setStats).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    let live = true;
    get(`/api/records?page=${page}&superclass=${filter}&q=${q}`)
      .then((d) => live && setList(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [page, filter, q]);
  useEffect(() => {
    if (!id) return;
    let live = true;
    setError(""); setRec((r) => r?.ecg_id === id ? r : null);
    get(`/api/records/${id}/process`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) }).then((d) => live && setRec(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [id, config]);

  const pages = Math.max(1, Math.ceil(list.total / 25));
  const pick = (key) => { setFilter(filter === key ? "" : key); setPage(1); };

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900">
      <h1 className="text-2xl font-bold text-teal-900">{info.name} ECG viewer {stats && <span className="text-base font-normal">({stats.total} records)</span>}</h1>
      <button onClick={onChange} className="mt-2 rounded border bg-white px-3 py-1">Change data source</button>
      <div className="my-4 flex flex-wrap gap-2">
        {Object.entries(info.classes).map(([key, [en, ar]]) => (
          <button key={key} onClick={() => pick(key)} aria-pressed={filter === key}
            className={`rounded border px-3 py-2 text-left ${filter === key ? "bg-teal-800 text-white" : "bg-white"}`}>
            <b>{key}</b> {stats?.counts[key]}
            <div className="text-sm">{en}</div>
            <div className="text-sm" dir="rtl">{ar}</div>
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <aside>
          <input value={q} onChange={(e) => { setQ(e.target.value.replace(/\D/g, "")); setPage(1); }}
            placeholder="Find by ECG ID" className="mb-2 w-full rounded border p-2" />
          <ul className="max-h-[65vh] overflow-auto rounded border bg-white">
            {list.items.map((r) => (
              <li key={r.ecg_id}>
                <button onClick={() => setId(r.ecg_id)}
                  className={`w-full border-b p-2 text-left ${id === r.ecg_id ? "bg-teal-100" : "hover:bg-slate-100"}`}>
                  <b>ECG {r.ecg_id}</b>, age {r.age ?? "?"}
                  <div className="text-sm text-slate-600">{r.superclasses.split(",").filter(Boolean).join(", ") || "No diagnostic class"}</div>
                </button>
              </li>
            ))}
            {!list.items.length && <li className="p-3">No records match.</li>}
          </ul>
          <div className="mt-2 flex items-center justify-between">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded border bg-white px-3 py-1 disabled:opacity-40">Previous</button>
            <span>{page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded border bg-white px-3 py-1 disabled:opacity-40">Next</button>
          </div>
        </aside>
        <section className="min-w-0">
          {error && <p className="rounded bg-red-100 p-3 text-red-800">{error}</p>}
          {!id && <p className="p-6">Choose a record to see its 12 leads.</p>}
          {id && !rec && !error && <p className="p-6">Loading ECG {id}…</p>}
          {id && rec && (
            <div key={rec.ecg_id}>
              <p className="mb-3"><b>ECG {rec.ecg_id}</b>, patient {rec.patient_id ?? "?"}, age {rec.age ?? "?"}, sex code {rec.sex ?? "?"}</p>
              <nav className="mb-3 flex flex-wrap gap-1 border-b">
                {TABS.map((n) => <button key={n} onClick={() => setTab(n)} aria-pressed={tab === n} className={`rounded-t px-3 py-2 ${tab === n ? "bg-teal-800 text-white" : "bg-white"}`}>{n}</button>)}
              </nav>
              {tab === "Acquisition" && <AcquisitionPanel data={rec} />}
              {tab === "Pre-filter QC" && (<>
                <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
                  <label>Missing samples <select value={config.repair} onChange={(e) => setConfig({ ...config, repair: e.target.value })} className="rounded border p-1">
                    <option value="interpolate">Interpolate short gaps</option><option value="zero">Fill with zeros</option><option value="mask">Keep as gaps</option>
                  </select></label>
                  <label>Longest gap to interpolate (ms) <input type="number" value={config.max_gap_ms} onChange={(e) => setConfig({ ...config, max_gap_ms: Number(e.target.value) })} className="w-20 rounded border p-1" /></label>
                </div>
                <Quality report={rec.quality} />
                <p className="mt-2 text-sm">Saturated, clipped and flat segments are hidden from the output traces. Flags are screening thresholds, not proof of a fault.</p>
              </>)}
              <div hidden={tab !== "Filtering"}>{catalog.length > 0 && <Filtering catalog={catalog} config={config} setConfig={setConfig} rec={rec} />}</div>
              {tab === "Analytics" && (
                <section className="rounded border bg-white p-4">
                  <p>Heart rate: <b>{rec.heart_rate ?? "–"}</b> bpm. RR interval: <b>{rec.rr ?? "–"}</b> s. SDNN: <b>{rec.sdnn ?? "–"}</b> ms.</p>
                  <p className="text-sm">Diagnostic labels (likelihood): {Object.entries(rec.labels).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
                  <p className="text-sm">Original report: {rec.report}</p>
                </section>
              )}
              {tab === "Results" && (<>
                <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                  <label>Lead <select value={lead} onChange={(e) => setLead(e.target.value)} className="rounded border p-1">{["All", ...rec.leads].map((n) => <option key={n}>{n}</option>)}</select></label>
                  <label>Zoom <input type="range" min="1" max="8" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
                  <label><input type="checkbox" checked={overlay} onChange={() => setOverlay(!overlay)} /> Show original (blue)</label>
                  <button onClick={() => save(rec, config)} className="rounded border bg-white px-3 py-1">Export report</button>
                </div>
                <div className="overflow-x-auto rounded border bg-white">
                  <div style={{ width: `${zoom * 100}%` }}>
                    {rec.leads.map((name, i) => (lead === "All" || lead === name) && (
                      <Trace key={name} name={name} values={rec.signal[i]} original={overlay && rec.original[i]} fs={rec.fs} peaks={name === "II" ? rec.peaks : []} />
                    ))}
                  </div>
                </div>
                <h2 className="my-2 font-bold">Signal quality after filtering</h2>
                <Quality report={rec.quality_after} />
              </>)}
              <p className="mt-2 text-sm text-slate-600">For study use, not diagnosis.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<Root />);
