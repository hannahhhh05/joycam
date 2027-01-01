import { useState } from 'react';
import Results from '../../components/Results';
import { Button, Empty, Head, LinkButton, Note } from '../../components/ui';
import { api } from '../../lib/api';
import type { PageProps } from './Overview';

export function Experiments({ ws, reload }: PageProps) {
  const approved = ws.variants.filter((v) => v.status === 'approved');
  const [picked, setPicked] = useState<string[]>([]);
  const [target, setTarget] = useState(Number(ws.study.settings.target_per_arm));
  const [error, setError] = useState('');
  const act = async (run: () => Promise<unknown>) => { setError(''); try { await run(); await reload(); setPicked([]); } catch (e) { setError((e as Error).message); } };
  return (
    <><Head title="Experiments">Each person is randomly given one version and keeps it. The original is always included.</Head>
      {error && <div className="mb-5"><Note tone="bad">{error}</Note></div>}
      {ws.experiments.length === 0 && <Empty title="No experiments yet" action={approved.length ? undefined : <LinkButton to={`/app/${ws.study.id}/studio`}>Open the studio</LinkButton>}>{approved.length ? 'Choose approved changes below to start one.' : 'Approve a change first. The agent then sets up the experiment.'}</Empty>}
      <div className="space-y-14">{[...ws.experiments].reverse().map((e) => <div key={e.id}><Results e={e} />{e.status === 'running' && <div className="mt-5 flex gap-2"><LinkButton to={`/s/${ws.study.id}`} target="_blank">Take part</LinkButton><Button look="danger" onClick={() => act(() => api('POST', `/experiments/${e.id}/stop`))}>Stop early</Button></div>}</div>)}</div>
      {approved.length > 0 && (
        <form className="mt-14 max-w-xl border-t border-line pt-6" onSubmit={(ev) => { ev.preventDefault(); void act(() => api('POST', `/studies/${ws.study.id}/experiments`, { name: picked.length > 1 ? `Compare ${picked.length} changes` : `Test: ${approved.find((v) => v.id === picked[0])?.title}`.slice(0, 200), variant_ids: picked, target_per_arm: target })); }}>
          <h2 className="font-semibold">Start another experiment</h2><p className="text-sm text-soft">Pick one change for an A/B test or several to compare rival explanations. This stops any running experiment.</p>
          <div className="my-3 space-y-1.5">{approved.map((v) => <label key={v.id} className="flex gap-2"><input type="checkbox" className="accent-ink" checked={picked.includes(v.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, v.id] : picked.filter((x) => x !== v.id))} />{v.title}</label>)}</div>
          <label className="flex items-center gap-2 text-sm">People per version<input className="input w-24" type="number" min={2} max={5000} value={target} onChange={(e) => setTarget(Number(e.target.value))} /></label>
          <Button type="submit" className="mt-4" disabled={!picked.length || picked.length > 4}>Start experiment</Button>
        </form>
      )}
    </>
  );
}
