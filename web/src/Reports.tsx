import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, FileClock, Pause, Pencil, Play, Plus, Trash2, Zap } from 'lucide-react';
import { DAY_NAMES, hourText, MAX_REPORTS, MAX_SOURCES, REPORT_SOURCES, REPORT_TEXT, scheduleText, TEMPLATES, type ReportForm, type Schedule } from '../../server/report-rules.ts';
import type { Report, ReportPart, ReportRun } from '../../server/reports.ts';
import { AiJobStatus } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { MODE_TEXT } from './coach-text.ts';
import { reportLink } from './route.ts';
import { Switch } from './TitleGenerator.tsx';
import { ago } from './video.tsx';

const REPORTS = '/api/ai/reports', PAGE = 20;
const EMPTY: ReportForm = { name: '', prompt: '', sources: ['my-analytics'], mode: 'regular', schedule: { every: 'week', day: 1, hour: 8 }, endsOn: null, telegram: true };
const EVERY: [Schedule['every'], string][] = [['hours', 'Every few hours'], ['day', 'Every day'], ['weekday', 'Monday to Friday'], ['week', 'Every week'], ['month', 'Every month']];
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const upTo = (n: number, first = 0) => Array.from({ length: n }, (_, i) => i + first);

/** Reports the AI writes on a schedule. */
export function Reports({ report, mayAsk }: { report?: number; mayAsk: boolean }) {
  if (!mayAsk) return <p className="notice">The reports are written with the owner's own Claude plan, so only the owner can use this page.</p>;
  return report ? <OneReport key={report} id={report} /> : <AllReports />;
}

function AllReports() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [form, setForm] = useState<ReportForm | null>(null);
  const load = () => api<{ reports: Report[] }>('GET', REPORTS).then((r) => { setReports(r.reports); setLost(null); }, (e: Error) => setLost(e.message));
  useEffect(() => { void load(); }, []);
  const full = reports !== null && reports.length >= MAX_REPORTS;

  return (
    <div className="titles-page">
      {form ? <Form start={form} title="New report" onCancel={() => setForm(null)} onSave={async (body) => { const made = await api<Report>('POST', REPORTS, body); location.hash = reportLink(made.id); }} /> : (
        <section aria-label="New report">
          <div className="titles-switches">
            <h2 className="section-title">Start a report</h2>
            <button className="btn btn--primary" disabled={full} onClick={() => setForm(EMPTY)}><Plus size={16} aria-hidden /> Write my own</button>
          </div>
          <ul className="report-templates">
            {TEMPLATES.map(({ about, ...t }) => <li key={t.name}><button disabled={full} onClick={() => setForm({ ...EMPTY, ...t })}><strong>{t.name}</strong><span>{about}</span><small>{scheduleText(t.schedule)}</small></button></li>)}
          </ul>
          <p className="hint">{full ? `You have ${MAX_REPORTS} reports, the most there can be. Delete one to start another.` : 'Nothing starts before you save it. Each run is one question to the AI, normally Claude on your laptop, and spends no YouTube search. With the laptop off it waits.'}</p>
        </section>
      )}
      <section aria-label="My reports">
        <h2 className="section-title">My reports{reports && reports.length > 0 && ` (${reports.length} of ${MAX_REPORTS})`}</h2>
        {lost && <p className="notice notice--error" role="alert">Couldn't load your reports: {lost} <button className="link-btn" onClick={() => void load()}>Try again</button></p>}
        {!reports ? !lost && <span className="skeleton drawer-skeleton" aria-label="Loading" />
          : !reports.length ? <div className="empty"><FileClock size={32} aria-hidden /><p>No reports yet. Pick one above, or write your own.</p></div>
            : <ul className="idea-list">{reports.map((r) => (
              <li key={r.id}>
                <p className="titles-title"><a href={reportLink(r.id)}><strong>{r.name}</strong></a><span className="score-chip score-chip--none">{r.paused ? 'Paused' : r.nextAt ? 'On' : 'Ended'}</span></p>
                <small>{timing(r)}</small>
                <small>{r.hidden && !r.runs.length ? HIDDEN : lastText(r.runs[0])}</small>
              </li>
            ))}</ul>}
      </section>
    </div>
  );
}

const HIDDEN = 'Results with your Analytics are hidden until your channel is connected to Google again.';
const timing = (r: Report) => [scheduleText(r.schedule), r.paused ? 'paused' : r.nextAt ? `next: ${when(r.nextAt)}` : 'its last day is over', r.endsOn && r.nextAt && `until ${r.endsOn}`, r.telegram ? 'also on Telegram' : 'only here'].filter(Boolean).join(' · ');
const lastText = (run?: ReportRun) => (!run ? 'It has not run yet.' : run.state === 'waiting' ? 'It is being written.' : run.state === 'failed' ? `It failed ${ago(run.startedAt)}: ${run.error}` : `Last report: ${ago(run.startedAt)}`);

function OneReport({ id }: { id: number }) {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [editing, setEditing] = useState(false), [deleting, setDeleting] = useState(false);
  const show = useRef(PAGE), path = `${REPORTS}/${id}`;
  const load = () => api<Report>('GET', `${path}?show=${show.current}`).then((r) => { setReport(r); setFailed(null); }, (e: Error) => setFailed(e.message));
  useEffect(() => { void load(); }, []);
  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    setFailed(null);
    try { await work(); await load(); } catch (err) { setFailed((err as Error).message); } finally { setBusy(false); quotaChanged(); }
  }
  const back = <a className="link-btn" href="#/reports"><ArrowLeft size={16} aria-hidden /> All reports</a>;
  const problem = failed && <p className="notice notice--error" role="alert">{failed === 'not found' ? 'This report is gone.' : failed}</p>;
  if (!report) return <div className="titles-page"><div>{back}</div>{problem || <span className="skeleton drawer-skeleton" aria-label="Loading" />}</div>;

  const [newest, ...older] = report.runs, writing = newest?.state === 'waiting';
  return (
    <div className="titles-page">
      <div>{back}</div>
      {editing ? <Form start={report} title="Edit report" onCancel={() => setEditing(false)} onSave={async (body) => { setReport(await api<Report>('POST', path, body)); setEditing(false); }} /> : (
        <section className="card titles-form" aria-label={report.name}>
          <h2>{report.name}</h2>
          <p className="report-wish">{report.prompt}</p>
          <p className="hint">{timing(report)}. Reads: {report.sources.map((s) => REPORT_SOURCES[s]).join(', ')}. {MODE_TEXT[report.mode].name}.</p>
          <div className="drawer-row report-acts">
            <button className="btn btn--primary" disabled={busy || writing} onClick={() => void act(() => api('POST', path + '/run', {}))}><Zap size={16} aria-hidden /> {writing ? 'Being written' : 'Run now'}</button>
            {(report.paused || report.nextAt) && <button className="btn btn--ghost" disabled={busy} onClick={() => void act(() => api('POST', path + '/pause', { paused: !report.paused }))}>{report.paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />} {report.paused ? 'Go on' : 'Pause'}</button>}
            <button className="btn btn--ghost" disabled={busy} onClick={() => setEditing(true)}><Pencil size={16} aria-hidden /> Edit</button>
            <button className="btn btn--ghost btn--danger" disabled={busy} onClick={() => setDeleting(true)}><Trash2 size={16} aria-hidden /> Delete</button>
          </div>
          {deleting && <p className="notice" role="alert">Delete this report and all its results? <button className="link-btn" disabled={busy} onClick={() => { setBusy(true); api('DELETE', path).then(() => { location.hash = '#/reports'; }, (e: Error) => { setFailed(e.message); setBusy(false); }); }}>Yes, delete</button> <button className="link-btn" onClick={() => setDeleting(false)}>Keep it</button></p>}
        </section>
      )}
      {problem}
      {report.hidden && <p className="notice">{HIDDEN} <a href="#/channel-settings">Channel Settings</a></p>}
      {newest ? <Result run={newest} onDone={load} /> : !report.hidden && <div className="empty"><FileClock size={32} aria-hidden /><p>No results yet. {report.nextAt && !report.paused ? `The first one starts ${when(report.nextAt)}, or with Run now.` : 'Run now makes one.'}</p></div>}
      {older.length > 0 && (
        <section aria-label="Earlier results">
          <h2 className="section-title">Earlier results</h2>
          {older.map((run) => <details key={run.id} className="ideas-earlier"><summary>{when(run.startedAt)}{run.state === 'failed' && ': failed'}</summary><Result run={run} onDone={load} /></details>)}
          {report.more && <button className="btn btn--ghost" onClick={() => { show.current += PAGE; void load(); }}>Show older ones</button>}
        </section>
      )}
      {newest && <p className="hint">Results are kept for 30 days, those with your Analytics only while your channel is connected.</p>}
    </div>
  );
}

function Result({ run, onDone }: { run: ReportRun; onDone: () => void }) {
  const { answer, used } = run;
  return (
    <section className="card report-result" aria-label={`Result of ${when(run.startedAt)}`}>
      <p className="hint">{when(run.startedAt)}{run.byHand && ', by hand'}</p>
      {run.state === 'waiting' && (run.job ? <AiJobStatus job={run.job} onEnd={onDone} /> : <p className="notice" role="status">Its sources are being read. <button className="link-btn" onClick={onDone}>Look again</button></p>)}
      {run.state === 'failed' && <p className="notice notice--error">This run failed: {run.error} The next one is tried as usual.</p>}
      {answer && <div className="coach-answer">{parts(answer.parts)}</div>}
      {answer && answer.left > 0 && <p className="hint">{answer.left === 1 ? '1 sentence was' : `${answer.left} sentences were`} left out: a number in it is in none of the sources.</p>}
      {run.notSent && <p className="hint">Telegram didn't get it: {run.notSent}</p>}
      {used.length > 0 && <p className="hint">Read: {used.map((u, i) => <span key={u.n}>{i > 0 && ', '}<a href={u.page} {...(u.page.startsWith('#') ? {} : { target: '_blank', rel: 'noreferrer' })}>{u.title}</a>{!u.ok && ' (nothing)'}</span>)}</p>}
    </section>
  );
}

/** Points next to each other are one list. */
function parts(all: ReportPart[]): ReactNode[] {
  const out: ReactNode[] = [];
  for (let i = 0; i < all.length; i++) {
    const p = all[i];
    if (p.kind === 'heading') out.push(<h3 key={i}>{p.text}</h3>);
    else if (p.kind === 'text') out.push(<p key={i}>{p.text}<Links part={p} /></p>);
    else {
      const from = i;
      while (all[i + 1]?.kind === 'point') i++;
      out.push(<ul key={from}>{all.slice(from, i + 1).map((x, n) => <li key={n}>{x.text}<Links part={x} /></li>)}</ul>);
    }
  }
  return out;
}
const Links = ({ part: { links } }: { part: ReportPart }) => links.length > 0 && <small className="report-links">{links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.title}</a>)}</small>;

function Form({ start, title, onSave, onCancel }: { start: ReportForm; title: string; onSave: (body: ReportForm) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState<ReportForm>({ name: start.name, prompt: start.prompt, sources: start.sources, mode: start.mode, schedule: start.schedule, endsOn: start.endsOn, telegram: start.telegram });
  const [failed, setFailed] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const set = (to: Partial<ReportForm>) => setForm({ ...form, ...to }), { schedule: s, sources } = form;
  const hour = 'hour' in s ? s.hour : 8;
  const every = (e: Schedule['every']) => set({ schedule: e === 'hours' ? { every: e, hours: 6 } : e === 'week' ? { every: e, day: 1, hour } : e === 'month' ? { every: e, date: 1, hour } : { every: e, hour } });
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailed(null);
    try { await onSave(form); } catch (err) { setFailed((err as Error).message); setBusy(false); }
  }
  return (
    <form className="card titles-form" onSubmit={(e) => void save(e)} aria-label={title}>
      <h2>{title}</h2>
      <label className="field">Name<input value={form.name} maxLength={REPORT_TEXT.name} onChange={(e) => set({ name: e.target.value })} placeholder="Weekly channel pulse" /></label>
      <label className="field">What do you want to read in it?
        <textarea rows={4} value={form.prompt} maxLength={REPORT_TEXT.prompt} onChange={(e) => set({ prompt: e.target.value })} />
      </label>
      <fieldset className="report-sources">
        <legend>What it reads (up to {MAX_SOURCES})</legend>
        {Object.entries(REPORT_SOURCES).map(([key, label]) => (
          <label key={key}><input type="checkbox" checked={sources.includes(key)} disabled={!sources.includes(key) && sources.length >= MAX_SOURCES} onChange={(e) => set({ sources: e.target.checked ? [...sources, key] : sources.filter((x) => x !== key) })} /> {label}</label>
        ))}
      </fieldset>
      <div className="report-when">
        <label className="field">How often<select value={s.every} onChange={(e) => every(e.target.value as Schedule['every'])}>{EVERY.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        {s.every === 'hours' && <label className="field">Hours between two<select value={s.hours} onChange={(e) => set({ schedule: { ...s, hours: Number(e.target.value) } })}>{upTo(24, 1).map((n) => <option key={n}>{n}</option>)}</select></label>}
        {s.every === 'week' && <label className="field">Day<select value={s.day} onChange={(e) => set({ schedule: { ...s, day: Number(e.target.value) } })}>{DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
        {s.every === 'month' && <label className="field">Day of the month<select value={s.date} onChange={(e) => set({ schedule: { ...s, date: Number(e.target.value) } })}>{upTo(28, 1).map((n) => <option key={n}>{n}</option>)}</select></label>}
        {s.every !== 'hours' && <label className="field">Time (Manila)<select value={s.hour} onChange={(e) => set({ schedule: { ...s, hour: Number(e.target.value) } })}>{upTo(24).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}</select></label>}
        <label className="field">Last day (optional)<input type="date" value={form.endsOn ?? ''} onChange={(e) => set({ endsOn: e.target.value || null })} /></label>
      </div>
      <div className="titles-switches">
        <Switch label="Thinking" value={form.mode} options={[['regular', MODE_TEXT.regular.name], ['deep', MODE_TEXT.deep.name]]} onChange={(mode) => set({ mode })} />
        <label className="report-telegram"><input type="checkbox" checked={form.telegram} onChange={(e) => set({ telegram: e.target.checked })} /> Send it to Telegram too</label>
      </div>
      <p className="hint">It starts within about 15 minutes of its time and comes when the AI has answered. Deep thinking uses more of your Claude plan.</p>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      <div className="drawer-row report-acts">
        <button className="btn btn--primary" disabled={busy || !form.name.trim() || !form.prompt.trim() || !sources.length}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
