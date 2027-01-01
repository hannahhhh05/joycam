import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button, EngineStatus, Loading, Note, Tag } from '../components/ui';
import { useWorkspace } from '../lib/agent';
import { api, ApiError, ensureSample, IN_BROWSER, setResearcherKey, useEngine } from '../lib/api';
import type { Study } from '../lib/types';
import { Activity } from './study/Activity';
import { Experiments } from './study/Experiments';
import { Findings } from './study/Findings';
import { Hypotheses } from './study/Hypotheses';
import { Overview } from './study/Overview';
import { SessionView, Sessions } from './study/Sessions';
import { Studio } from './study/Studio';
import Dashboard from './Dashboard';
import NewStudy from './NewStudy';

const TABS = [['', 'Overview'], ['sessions', 'Sessions'], ['findings', 'Findings'], ['hypotheses', 'Hypotheses'], ['studio', 'Studio'], ['experiments', 'Experiments'], ['activity', 'Agent activity']];

function StudyRoutes() {
  const { studyId } = useParams();
  const { data, error, reload } = useWorkspace(studyId);
  const engine = useEngine();
  if (error) return <div className="space-y-4"><Note tone="bad">{error.status === 404 ? 'This study does not exist in this browser. It may have been created somewhere else or deleted.' : error.message}</Note><Link className="underline" to="/app">All studies</Link></div>;
  if (!data) return engine.status === 'ready' ? <Loading /> : null;
  const p = { ws: data, reload };
  return (
    <>
      {data.study.kind === 'sample' && <div className="mb-6"><Note tone="warn"><strong className="font-semibold">Demonstration data.</strong> A script recorded these sessions by operating the real shop. No people took part, so the findings are not research results.</Note></div>}
      <Routes>
        <Route index element={<Overview {...p} />} />
        <Route path="sessions" element={<Sessions {...p} />} />
        <Route path="sessions/:sessionId" element={<SessionView {...p} />} />
        <Route path="findings" element={<Findings {...p} />} />
        <Route path="hypotheses" element={<Hypotheses {...p} />} />
        <Route path="studio" element={<Studio {...p} />} />
        <Route path="experiments" element={<Experiments {...p} />} />
        <Route path="activity" element={<Activity {...p} />} />
      </Routes>
    </>
  );
}

function Key({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState('');
  return <form className="mx-auto max-w-sm py-20" onSubmit={(e) => { e.preventDefault(); setResearcherKey(v); onDone(); }}><h1 className="text-xl font-semibold">Researcher access</h1><label className="mt-4 block text-sm font-medium">Access key<input type="password" autoComplete="off" className="input mt-1" value={v} onChange={(e) => setV(e.target.value)} /></label><Button type="submit" look="primary" className="mt-3">Open workspace</Button></form>;
}

export default function Workspace() {
  const [studies, setStudies] = useState<Study[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [about, setAbout] = useState<{ engine: string } | null>(null);
  const engine = useEngine();
  const { pathname } = useLocation();
  const go = useNavigate();
  const current = pathname.match(/^\/app\/(std_\w+)/)?.[1];
  const load = async () => {
    try {
      await ensureSample().catch((e) => { if (e.status === 401) throw e; });
      setStudies(await api<Study[]>('GET', '/studies'));
      setAbout(await api('GET', '/health'));
      setError(null);
    } catch (e) { setError(e as ApiError); }
  };
  useEffect(() => { void load(); }, [current]);
  if (error?.status === 401) return <Key onDone={load} />;
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Workspace" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-wash px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-0 lg:border-b-0 lg:border-r lg:py-5">
        <Link to="/" className="px-2 font-semibold tracking-tight lg:mb-6">JoyCam</Link>
        <NavLink end to="/app" className={({ isActive }) => `rounded-md px-2 py-1.5 text-sm ${isActive ? 'bg-white font-medium shadow-xs' : 'text-soft hover:text-ink'}`}>Studies</NavLink>
        {current && <>
          {studies && <select aria-label="Study" className="my-0 min-w-0 flex-1 rounded-md border border-line-strong bg-white px-2 py-1.5 text-sm lg:my-4 lg:flex-none" value={current} onChange={(e) => go(`/app/${e.target.value}`)}>{studies?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
          <div className="flex w-full gap-0.5 overflow-x-auto lg:flex-col">{TABS.map(([path, label]) => <NavLink key={path} end={path === ''} to={`/app/${current}${path && '/' + path}`} className={({ isActive }) => `whitespace-nowrap rounded-md px-2 py-1.5 text-sm ${isActive ? 'bg-white font-medium shadow-xs' : 'text-soft hover:text-ink'}`}>{label}</NavLink>)}</div>
        </>}
        <div className="mt-auto hidden px-2 text-[13px] text-soft lg:block">
          {about && <p>Reasoning: {about.engine === 'rules' ? 'rule-based engine' : about.engine}</p>}
          <p className="mt-1">{IN_BROWSER ? 'Running in this browser. Data stays on this device.' : 'Connected to your JoyCam server.'}</p>
        </div>
      </nav>
      <main className="mx-auto w-full min-w-0 max-w-6xl px-5 py-8 lg:px-10">
        {engine.status !== 'ready' && <div className="mb-6"><EngineStatus /></div>}
        {error && <Note tone="bad">{error.message}</Note>}
        <Routes>
          <Route index element={studies ? <Dashboard studies={studies} /> : !error && engine.status === 'ready' ? <Loading /> : null} />
          <Route path="new" element={<NewStudy />} />
          <Route path=":studyId/*" element={<StudyRoutes key={current} />} />
        </Routes>
      </main>
    </div>
  );
}
export const SampleTag = ({ study }: { study: Study }) => (study.kind === 'sample' ? <Tag tone="warn">Demonstration data</Tag> : study.kind === 'try' ? <Tag>Walkthrough</Tag> : null);
