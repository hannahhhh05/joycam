import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import AgentLog from '../components/AgentLog';
import Consent from '../components/Consent';
import HypothesisCard from '../components/HypothesisCard';
import LiveSession, { type Permissions } from '../components/LiveSession';
import VariantReview from '../components/VariantReview';
import Wrapup from '../components/Wrapup';
import { Button, EngineStatus, LinkButton, Note, PAGES, Source, Spinner, clock } from '../components/ui';
import { runAgent, useWorkspace } from '../lib/agent';
import { api, IN_BROWSER, startEngine } from '../lib/api';
import type { Detail, Interview, Joined, Run, Step } from '../lib/types';

const STAGES = ['Use the shop', 'Your report', 'Hypotheses', 'The fix', 'Try it again', 'Compare'];
const TASK = { title: 'Buy a desk lamp', instructions: 'You have $80 to spend, including delivery. Find a lamp you like and order it. This shop is not real, so use the details below.' };
type Phase = 'intro' | 'live' | 'wrapup' | 'report' | 'hypotheses' | 'fix' | 'again' | 'again-wrapup' | 'compare';
const STAGE_OF: Record<Phase, number> = { intro: 0, live: 0, wrapup: 0, report: 1, hypotheses: 2, fix: 3, again: 4, 'again-wrapup': 4, compare: 5 };

export default function Try() {
  const [phase, setPhase] = useState<Phase>('intro');
  const [permissions, setPermissions] = useState<Permissions>({ camera: false, microphone: false });
  const [studyId, setStudyId] = useState<string>();
  const [done, setDone] = useState<{ joined: Joined; questions: Interview[] } | null>(null);
  const [first, setFirst] = useState<Detail | null>(null);
  const [second, setSecond] = useState<Detail | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [deleted, setDeleted] = useState(false);
  const join = useRef<Promise<Joined> | null>(null);
  const { data: ws, reload } = useWorkspace(studyId);
  useEffect(() => { startEngine().catch(() => {}); }, []);
  useEffect(() => { scrollTo(0, 0); }, [phase]);

  const person = useRef('visitor-' + Math.random().toString(36).slice(2, 10));
  const consent = (p: Permissions) => ({ participant: person.current, consent: { behaviour: true, ...p } });

  function begin(p: Permissions) {
    setPermissions(p);
    // The shop opens at once; the session is created as soon as the engine is ready and buffered events follow.
    join.current = (async () => {
      const s = await api<{ id: string }>('POST', '/studies', { name: 'Your walkthrough', objective: 'See what got in the way of buying a lamp.', task: TASK, kind: 'try', settings: { cooldown_s: 20, max_questions: 2, min_sessions: 1 } });
      setStudyId(s.id);
      return api<Joined>('POST', `/join/${s.id}`, consent(p));
    })();
    setPhase('live');
  }
  async function report() {
    try { setFirst(await api<Detail>('GET', `/sessions/${done!.joined.session_id}/detail`)); await reload(); setPhase('report'); } catch (e) { setError((e as Error).message); }
  }
  async function investigate() {
    setPhase('hypotheses'); setSteps([]); setRun(null);
    try { setRun(await runAgent(studyId!, (_, s) => setSteps((old) => [...old, ...s]), 550)); await reload(); } catch (e) { setError((e as Error).message); }
  }
  const approved = ws?.variants.findLast((v) => v.status === 'approved');
  const variant = ws?.variants.findLast((v) => ['generated', 'validated', 'invalid', 'approved'].includes(v.status));
  const hypothesis = ws?.hypotheses.find((h) => h.id === variant?.hypothesis_id);
  const finding = ws?.findings.find((f) => f.id === hypothesis?.finding_id);

  async function again() {
    const joined = await api<Joined>('POST', `/join/${studyId}`, { ...consent(permissions), walkthrough_variant: approved!.id }).catch((e) => { setError(e.message); return null; });
    if (!joined) return;
    join.current = Promise.resolve(joined);
    setDone({ joined, questions: [] });
    setPhase('again');
  }
  async function compare() {
    try { setSecond(await api<Detail>('GET', `/sessions/${done!.joined.session_id}/detail`)); setPhase('compare'); } catch (e) { setError((e as Error).message); }
  }

  const header = (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-5 py-3">
      <Link to="/" className="font-semibold tracking-tight">JoyCam</Link>
      <ol className="flex flex-1 gap-x-5 overflow-x-auto text-sm">{STAGES.map((s, i) => <li key={s} aria-current={i === STAGE_OF[phase] ? 'step' : undefined} className={`whitespace-nowrap ${i === STAGE_OF[phase] ? 'font-medium' : i < STAGE_OF[phase] ? 'text-soft' : 'text-faint'} ${i === STAGE_OF[phase] ? '' : 'max-md:hidden'}`}><span className="mr-1.5 font-mono text-xs">{i + 1}</span>{s}</li>)}</ol>
      <Link to="/app" className="text-sm text-soft underline decoration-line-strong underline-offset-4 hover:text-ink">Skip to the sample study</Link>
    </header>
  );

  if (phase === 'live' || phase === 'again') return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">{header}
      <LiveSession key={phase} task={TASK} join={join.current!} patch={phase === 'again' ? { [approved!.file]: approved!.after } : undefined} permissions={permissions} onFinished={(r) => { setDone(r); setPhase(phase === 'again' ? 'again-wrapup' : 'wrapup'); }} />
    </div>
  );
  if ((phase === 'wrapup' || phase === 'again-wrapup') && done) return <div>{header}<Wrapup key={phase} joined={done.joined} questions={phase === 'wrapup' ? done.questions : []} onDone={phase === 'wrapup' ? report : compare} />{error && <div className="mx-auto max-w-lg px-5"><Note tone="bad">{error}</Note></div>}</div>;

  return (
    <div>{header}
      <main className={`mx-auto px-5 py-12 ${phase === 'fix' ? 'max-w-6xl' : 'max-w-3xl'}`}>
        {error && <div className="mb-6"><Note tone="bad">{error}</Note></div>}
        {phase === 'intro' && (
          <div className="mx-auto max-w-xl">
            <h1 className="text-2xl font-semibold tracking-tight">Buy a lamp. JoyCam will watch where it goes wrong.</h1>
            <p className="mb-7 mt-3 text-soft">The shop has real usability problems built into it. Use it the way you normally would. Afterwards you get a report on your own session, and the agent changes the shop based on it. It takes about two minutes.</p>
            <Consent onStart={begin} where={IN_BROWSER ? 'It all stays in this browser tab and is never uploaded.' : 'It is stored on this JoyCam server.'} />
            <div className="mt-4"><EngineStatus /></div>
          </div>
        )}
        {phase === 'report' && first && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{first.frictions.length ? `We saw ${first.frictions.length} moment${first.frictions.length === 1 ? '' : 's'} of friction` : 'That went smoothly'}</h1>
            <p className="mt-2 text-soft">You {first.session.status === 'completed' ? 'finished' : 'stopped'} after {clock(first.session.duration_ms)}, with {first.metrics.clicks} clicks, {first.metrics.wasted_clicks} of which changed nothing on screen.</p>
            <ol className="mt-8">
              {first.frictions.map((f) => (
                <li key={f.id} className="grid gap-x-5 gap-y-1 border-t border-line py-4 sm:grid-cols-[5rem_1fr]">
                  <span className="font-mono text-sm text-soft">{clock(f.t)}</span>
                  <div><Source kind={f.kind === 'verbal' ? 'reported' : 'observed'} /><p className="font-medium">{f.observation}</p>
                    {first.interviews.filter((i) => i.friction_id === f.id && i.answer).map((i) => <p key={i.id} className="mt-1"><Source kind="reported" /> <span className="block">&ldquo;{i.answer}&rdquo;</span></p>)}
                    <p className="mt-1 text-sm text-soft">Could mean: {f.interpretations.join('; ').toLowerCase()}.</p></div>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap gap-2">
              {first.frictions.length ? <Button look="primary" size="lg" onClick={investigate}>Ask the agent why</Button> : <LinkButton look="primary" size="lg" to="/app">See a session that did not</LinkButton>}
              {!deleted && <Button look="danger" size="lg" onClick={() => api('DELETE', `/studies/${studyId}`).then(() => { setDeleted(true); setPhase('intro'); setDone(null); setFirst(null); setStudyId(undefined); })}>Delete my session</Button>}
            </div>
          </>
        )}
        {phase === 'hypotheses' && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{run ? 'Several explanations fit what happened' : 'The agent is investigating'}</h1>
            {run && <p className="mt-2 max-w-[65ch] text-soft">This is one session, so confidence is capped and nothing here is proven. A real study would ask for more people before changing anything.</p>}
            {run && variant && <Button look="primary" size="lg" className="mt-5" onClick={() => setPhase('fix')}>See the change it wrote</Button>}
            <div className="mt-8 grid gap-10 md:grid-cols-[1fr_15rem]">
              <div className="min-w-0">{run ? ws?.findings.map((f) => (
                <section key={f.id} className="mb-8"><h2 className="mb-2 font-semibold">{PAGES[f.page]}</h2>{ws.hypotheses.filter((h) => h.finding_id === f.id).map((h, i) => <HypothesisCard key={h.id} h={h} finding={f} open={i === 0 && h.id === variant?.hypothesis_id} />)}</section>
              )) : <p className="flex items-center gap-2 text-soft"><Spinner />Reading your session</p>}</div>
              <div><h2 className="mb-3 text-sm font-medium">Agent log</h2><AgentLog steps={steps} /></div>
            </div>
            {run && !variant && (<div className="space-y-4"><Note>{run.message || 'The evidence does not point to a change worth testing.'}</Note><LinkButton look="primary" to="/app">See a full study instead</LinkButton></div>)}
          </>
        )}
        {phase === 'fix' && variant && (
          <VariantReview key={variant.id} variant={variant} hypothesis={hypothesis} evidence={finding?.evidence.filter((e) => hypothesis?.supporting.includes(e.eid)) ?? []} onChange={reload}
            extra={variant.status === 'approved' && <Button look="primary" onClick={again}>Use the shop with this change</Button>} />
        )}
        {phase === 'fix' && !variant && <div className="space-y-4"><Note>You rejected every change the agent had for this explanation. That is a valid outcome.</Note><LinkButton look="primary" to="/app">Explore the sample study</LinkButton></div>}
        {phase === 'compare' && first && second && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">Before and after, for one person</h1>
            <table className="mt-6 w-full text-left"><thead className="text-sm text-soft"><tr><th className="py-2 font-normal">Your session</th><th className="font-normal">Original</th><th className="font-normal">With the change</th></tr></thead>
              <tbody className="tabular-nums">{([['Finished the task', (d: Detail) => (d.session.status === 'completed' ? 'Yes' : 'No')], ['Time', (d: Detail) => clock(d.session.duration_ms)], ['Clicks', (d: Detail) => d.metrics.clicks], ['Clicks with no effect', (d: Detail) => d.metrics.wasted_clicks], ['Form errors', (d: Detail) => d.metrics.validation_errors], ['Moments of friction', (d: Detail) => d.frictions.length], ['Ease, out of 7', (d: Detail) => d.session.ease ?? 'n/a']] as const).map(([k, get]) => <tr key={k} className="border-t border-line"><td className="py-2.5">{k}</td><td>{get(first)}</td><td className="font-medium">{get(second)}</td></tr>)}</tbody></table>
            <div className="mt-6"><Note tone="warn">This does not show that the change works. You had already done the task once, so you would expect to be faster. That is why JoyCam gives different people different versions and waits for enough of them.</Note></div>
            <div className="mt-8 flex flex-wrap gap-2"><LinkButton look="primary" size="lg" to="/app">See a finished experiment</LinkButton><LinkButton size="lg" to="/app/new">Set up your own study</LinkButton></div>
          </>
        )}
      </main>
    </div>
  );
}
