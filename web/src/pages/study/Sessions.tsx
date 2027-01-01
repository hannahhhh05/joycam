import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Replay from '../../components/Replay';
import { Button, Empty, Head, LinkButton, Loading, Note, Source, Status, Tag, clock } from '../../components/ui';
import { api } from '../../lib/api';
import type { Detail, TrackEvent } from '../../lib/types';
import type { PageProps } from './Overview';

const armName = (ws: PageProps['ws'], s: { arm: string | null; experiment_id: string | null }) => (s.arm === 'walkthrough' ? 'Walkthrough of a change' : s.arm ? ws.experiments.find((e) => e.id === s.experiment_id)?.arms.find((a) => a.key === s.arm)?.label ?? s.arm : 'Original');

export function Sessions({ ws }: PageProps) {
  const [all, setAll] = useState(false);
  const sessions = [...ws.sessions].reverse().sort((a, b) => Number(!!a.experiment_id) - Number(!!b.experiment_id));
  const shown = all ? sessions : sessions.slice(0, 20);
  if (!sessions.length) return <><Head title="Sessions" /><Empty title="Nobody has taken part yet" action={<LinkButton to={`/s/${ws.study.id}`} target="_blank">Take part yourself</LinkButton>}>Share the participant link from the overview.</Empty></>;
  return (
    <><Head title="Sessions">{sessions.length} recorded, {ws.study.counts.completed} finished the task.</Head>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="text-soft"><tr>{['Session', 'Outcome', 'Length', 'Friction', 'Ease', 'Version', 'Participant'].map((h) => <th key={h} className="pb-2 font-normal">{h}</th>)}</tr></thead>
        <tbody className="tabular-nums">{shown.map((s) => <tr key={s.id} className="border-t border-line hover:bg-wash"><td className="py-2.5"><Link className="font-mono underline decoration-line-strong underline-offset-4" to={s.id}>{s.id.slice(-6)}</Link></td><td><Status value={s.status} /></td><td>{clock(s.duration_ms)}</td><td>{ws.frictions.filter((f) => f.session_id === s.id).length}</td><td>{s.ease ?? 'n/a'}</td><td>{armName(ws, s)}</td><td>{s.source === 'synthetic' ? <Tag tone="warn">Simulated</Tag> : 'Person'}</td></tr>)}</tbody></table></div>
      {!all && sessions.length > 20 && <Button className="mt-4" onClick={() => setAll(true)}>Show all {sessions.length}</Button>}
    </>
  );
}

const line = (e: TrackEvent): string | null => {
  const d = e.data;
  switch (e.type) {
    case 'page': return `Opened ${d.key}`;
    case 'click': return `Clicked ${d.label}${d.effect ? '' : ' (no visible change)'}`;
    case 'validation': return `${d.field} was rejected`;
    case 'action': return String(d.name).replaceAll('_', ' ') + (d.key ? `: ${d.key}` : '');
    case 'task': return `Task ${d.status}`;
    case 'help': return 'Asked for help';
    case 'dwell': return `Rested on ${d.label || e.component} for ${(Number(d.ms) / 1000).toFixed(1)}s`;
    case 'seen': return `${d.label} came into view`;
    default: return null;
  }
};

export function SessionView({ ws, reload }: PageProps) {
  const { sessionId } = useParams();
  const [query] = useSearchParams();
  const go = useNavigate();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState(Number(query.get('t') ?? 0));
  const [now, setNow] = useState(at);
  const [view, setView] = useState<'friction' | 'events'>('friction');
  useEffect(() => { api<Detail>('GET', `/sessions/${sessionId}/detail`).then(setD, (e) => setError(e.message)); }, [sessionId]);
  if (error) return <Note tone="bad">{error}</Note>;
  if (!d) return <Loading />;
  const jump = (t: number) => { setAt(Math.max(0, t - 1500) + Math.random() / 1000); };
  return (
    <>
      <Head title={`Session ${d.session.id.slice(-6)}`} actions={<Button look="danger" onClick={async () => { if (confirm('Delete this session, its recording and its answers? This cannot be undone.')) { await api('DELETE', `/researcher/sessions/${d.session.id}`); await reload(); go(`/app/${ws.study.id}/sessions`); } }}>Delete session</Button>}>
        <span className="flex flex-wrap items-center gap-2"><Status value={d.session.status} />{d.session.source === 'synthetic' && <Tag tone="warn">Simulated participant</Tag>}<span>{armName(ws, d.session)}, {d.metrics.clicks} clicks{d.session.ease ? `, ease ${d.session.ease} of 7` : ''}</span></span>
      </Head>
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Replay d={d} at={at} onTime={setNow} />
        <aside className="min-w-0">
          <div className="mb-3 flex gap-1" role="tablist">{(['friction', 'events'] as const).map((v) => <Button key={v} role="tab" aria-selected={view === v} size="sm" look={view === v ? 'plain' : 'quiet'} onClick={() => setView(v)}>{v === 'friction' ? 'Friction and answers' : 'All events'}</Button>)}</div>
          <div className="max-h-[680px] overflow-y-auto pr-1">
            {view === 'friction' ? (d.frictions.length + d.interviews.length === 0 ? <p className="text-soft">No friction was detected in this session.</p> : [
              ...d.frictions.map((f) => ({ t: f.t, el: <button key={f.id} onClick={() => jump(f.t)} className={`block w-full border-t border-line py-3 text-left hover:bg-wash ${now >= f.t && now <= f.t_end + 1500 ? 'bg-wash' : ''}`}><span className="flex justify-between"><Source kind={f.kind === 'verbal' ? 'reported' : 'observed'} /><span className="font-mono text-xs text-soft">{clock(f.t)}</span></span><span className="block font-medium">{f.observation}</span><span className="block text-sm text-soft">Severity {f.severity} of 3, {Math.round(f.confidence * 100)}% sure this is friction. Could mean: {f.interpretations.join('; ').toLowerCase()}.</span>{f.visual.map((v, i) => <span key={i} className="mt-1 flex gap-2 text-sm"><Source kind="visual" />{v.text}</span>)}</button> })),
              ...d.interviews.map((i) => ({ t: i.t, el: <div key={i.id} className="border-t border-line py-3"><span className="flex justify-between"><Source kind="reported" /><span className="font-mono text-xs text-soft">{i.mode === 'post_task' ? 'After the task' : clock(i.t)}</span></span><p className="text-sm text-soft">{i.question}</p><p>{i.answer ? <>&ldquo;{i.answer}&rdquo;</> : <span className="text-soft">{i.status === 'dismissed' ? 'Skipped' : 'Not answered'}</span>}</p></div> })),
            ].sort((a, b) => a.t - b.t).map((x) => x.el)) : (
              <ol className="text-sm">{d.events.map((e) => { const text = line(e); return text && <li key={e.id}><button onClick={() => jump(e.t + 1500)} className="flex w-full gap-3 rounded px-1 py-1 text-left hover:bg-wash"><span className="font-mono text-xs leading-6 text-soft">{clock(e.t)}</span><span>{text}</span></button></li>; })}</ol>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
