import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import Consent from '../components/Consent';
import LiveSession, { type Permissions } from '../components/LiveSession';
import { Button, EngineStatus, Loading, Note } from '../components/ui';
import Wrapup from '../components/Wrapup';
import { api, IN_BROWSER } from '../lib/api';
import type { Interview, Joined } from '../lib/types';

type Info = { id: string; name: string; task: { title: string; instructions: string }; retention_days: number };
const me = () => { let id = localStorage.getItem('joycam-participant'); if (!id) localStorage.setItem('joycam-participant', (id = crypto.randomUUID())); return id; };

/** The page a study participant sees. `?participant=` and `?source=synthetic` are used by the scripted sample. */
export default function Participant() {
  const { studyId } = useParams();
  const [query] = useSearchParams();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState<{ joined: Joined; permissions: Permissions } | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrap, setWrap] = useState<{ joined: Joined; questions: Interview[] } | null>(null);
  const [end, setEnd] = useState<'' | 'done' | 'deleted'>('');
  useEffect(() => { api<Info>('GET', `/join/${studyId}`).then(setInfo, (e) => setError(e.message)); }, [studyId]);

  async function begin(permissions: Permissions) {
    setBusy(true);
    try {
      const joined = await api<Joined>('POST', `/join/${studyId}`, { participant: query.get('participant') ?? me(), source: query.get('source') === 'synthetic' ? 'synthetic' : 'human', consent: { behaviour: true, ...permissions } });
      setLive({ joined, permissions });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  if (end) return (
    <main className="mx-auto max-w-lg px-5 py-20">
      <h1 className="text-xl font-semibold tracking-tight">{end === 'done' ? 'Thank you, that is everything' : 'Your session was deleted'}</h1>
      <p className="mt-2 text-soft">{end === 'done' ? 'You can close this page.' : 'The recording, events and answers have been removed.'}</p>
      {end === 'done' && wrap && <Button className="mt-5" look="danger" onClick={() => api('DELETE', `/sessions/${wrap.joined.session_id}`, undefined, wrap.joined.token).then(() => setEnd('deleted'), (e) => setError(e.message))}>Delete my session</Button>}
    </main>
  );
  if (wrap) return <Wrapup joined={wrap.joined} questions={wrap.questions} onDone={() => setEnd('done')} />;
  if (live && info) return <div className="flex min-h-dvh flex-col lg:h-dvh"><LiveSession task={info.task} join={Promise.resolve(live.joined)} patch={live.joined.patch} permissions={live.permissions} onFinished={setWrap} /></div>;
  return (
    <main className="mx-auto max-w-xl px-5 py-14">
      {error && <Note tone="bad">{error}</Note>}
      {!info ? !error && <Loading /> : (
        <>
          <p className="text-soft">{info.name}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{info.task.title}</h1>
          <p className="mb-8 mt-2">{info.task.instructions}</p>
          <Consent retention={info.retention_days} busy={busy} onStart={begin} where={IN_BROWSER ? 'Everything stays in this browser.' : 'Recordings are stored by the research team running this study.'} />
          <div className="mt-4"><EngineStatus /></div>
        </>
      )}
    </main>
  );
}
