import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AgentLog from '../../components/AgentLog';
import { Button, Head, LinkButton, Note, Spinner } from '../../components/ui';
import { runAgent } from '../../lib/agent';
import { api, BASE } from '../../lib/api';
import type { Run, Step, Workspace } from '../../lib/types';

export type PageProps = { ws: Workspace; reload: () => Promise<void> };
const LOOP = [['OBSERVE', 'Observe'], ['DETECT', 'Detect'], ['INVESTIGATE', 'Investigate'], ['HYPOTHESISE', 'Hypothesise'], ['GENERATE', 'Generate'], ['APPROVAL', 'Your approval'], ['EXPERIMENT', 'Experiment'], ['EVALUATE', 'Evaluate'], ['REFINE', 'Refine']];

export function Loop({ run }: { run: Run | null }) {
  const at = run ? (run.state === 'DONE' ? LOOP.length : LOOP.findIndex(([s]) => s === run.state)) : -1;
  return <ol className="flex flex-wrap gap-x-1 gap-y-2 text-sm">{LOOP.map(([s, label], i) => <li key={s} aria-current={i === at ? 'step' : undefined} className={`flex items-center rounded px-2 py-1 ${i === at ? 'bg-ink font-medium text-white' : i < at ? 'bg-wash' : 'text-soft'}`}>{label}</li>)}</ol>;
}

const NEXT: Record<string, [string, string]> = { preview: ['studio', 'Open the studio'], approval: ['studio', 'Review the change'], participants: ['experiments', 'See enrolment'] };

export function Overview({ ws, reload }: PageProps) {
  const { study, run } = ws;
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [live, setLive] = useState<Run | null>(run);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const go = useNavigate();
  useEffect(() => setLive(run), [run]);
  const link = `${location.origin}${BASE}s/${study.id}`;
  async function start() {
    setBusy(true); setSteps([]); setError('');
    try { await runAgent(study.id, (r, s) => { setLive(r); setSteps((o) => [...o, ...s]); }, 250); } catch (e) { setError((e as Error).message); }
    await reload(); setBusy(false);
  }
  const c = study.counts;
  const next = live?.waiting_for ? NEXT[live.waiting_for] : undefined;
  return (
    <>
      <Head title={study.name} actions={<><LinkButton to={`/s/${study.id}`} target="_blank">Take part</LinkButton><Button onClick={() => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? 'Copied' : 'Copy link'}</Button><Button look="primary" onClick={start} disabled={busy}>{busy ? <><Spinner />Working</> : live && live.status !== 'done' ? 'Continue agent' : 'Run agent'}</Button></>}>{study.objective}</Head>
      <section className="rounded-lg border border-line p-5">
        <Loop run={live} />
        <div className="mt-4" aria-live="polite">{live ? <p className="max-w-[75ch]">{live.message || (live.status === 'running' ? 'Ready to continue.' : 'Finished.')}</p> : <p className="text-soft">The agent has not run yet. It reads finished sessions and stops whenever it needs you.</p>}</div>
        {next && !busy && <LinkButton size="sm" className="mt-3" to={`/app/${study.id}/${next[0]}`}>{next[1]}</LinkButton>}
        {error && <div className="mt-3"><Note tone="bad">{error}</Note></div>}
        {steps.length > 0 && <div className="mt-6 border-t border-line pt-5"><AgentLog steps={steps} /></div>}
      </section>
      <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">{([['Sessions', c.sessions, 'sessions'], ['Finished the task', c.sessions ? `${Math.round((c.completed / c.sessions) * 100)}%` : 'n/a', 'sessions'], ['Friction events', c.frictions, 'findings'], ['Hypotheses', c.hypotheses, 'hypotheses'], ['Changes', c.variants, 'studio'], ['Experiments', c.experiments, 'experiments']] as const).map(([k, v, to]) => <div key={k} className="border-t border-line pt-2"><dt className="text-sm text-soft">{k}</dt><dd><button className="text-2xl font-semibold tracking-tight hover:underline" onClick={() => go(`/app/${study.id}/${to}`)}>{v}</button></dd></div>)}</dl>
      <section className="mt-10 grid gap-10 md:grid-cols-2">
        <div><h2 className="font-semibold">Task</h2><p className="mt-1 font-medium">{study.task.title}</p><p className="text-soft">{study.task.instructions}</p></div>
        <div><h2 className="font-semibold">Limits</h2><p className="mt-1 text-soft">The agent needs {study.settings.min_sessions} affected sessions before it proposes a change, {study.settings.target_per_arm} people per version before it reads a result, and stops after {study.settings.max_iterations} experiments. {study.kind === 'sample' ? 'These sample sessions are kept.' : `Sessions are deleted after ${study.settings.retention_days} days.`}</p></div>
      </section>
      <div className="mt-10 flex gap-2 border-t border-line pt-5">
        <Button look="quiet" onClick={async () => { const d = await api('GET', `/studies/${study.id}/export`); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' })); a.download = `joycam-${study.id}.json`; a.click(); }}>Export study</Button>
        {study.kind !== 'sample' && <Button look="quiet" onClick={async () => { if (confirm(`Delete "${study.name}" and all of its sessions? This cannot be undone.`)) { await api('DELETE', `/studies/${study.id}`); go('/app'); } }}>Delete study</Button>}
      </div>
    </>
  );
}
