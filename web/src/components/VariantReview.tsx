import { Check, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { Evidence, Hypothesis, Variant } from '../lib/types';
import { PAGE_OF } from '../lib/shop';
import Diff from './Diff';
import EvidenceList from './EvidenceList';
import ShopFrame from './ShopFrame';
import { Button, Note, Status, engineName } from './ui';

type Props = { variant: Variant; hypothesis?: Hypothesis; evidence: Evidence[]; studyId?: string; onChange: () => Promise<void> | void; extra?: ReactNode };

export default function VariantReview({ variant: v, hypothesis, evidence, studyId, onChange, extra }: Props) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const page = PAGE_OF[v.file];
  const patch = { [v.file]: v.after };
  async function act(path: string, body?: unknown, label = path) {
    setBusy(label); setError('');
    try { await api('POST', `/variants/${v.id}/${path}`, body); await onChange(); } catch (e) { setError((e as Error).message); }
    setBusy('');
  }
  const decide = (decision: string) => act('decision', { decision, feedback }, decision);
  return (
    <article>
      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold tracking-tight">{v.title}</h2><Status value={v.status} /></div>
        <p className="mt-1 max-w-[70ch] text-soft">{v.explanation}</p>
        <p className="mt-2 text-sm text-soft"><span className="font-mono">{v.file}</span>, version {v.version}, written by the {engineName(v.engine).toLowerCase()}{v.engine === 'rules' && ' from a fixed library of edits'}.</p>
      </header>
      {v.status === 'generated' && <div className="sr-only" aria-hidden><ShopFrame key={v.id} title="Sandbox checks" patch={patch} smoke className="h-[700px] w-[1000px]" onMessage={(m) => { if (m.type === 'checks') void act('checks', { checks: m.checks }); }} /></div>}
      <div className="grid gap-4 xl:grid-cols-2">
        {([['Original', {}], ['Modified', patch]] as const).map(([name, p]) => (
          <figure key={name} className="min-w-0"><figcaption className="mb-1.5 text-sm font-medium">{name}</figcaption><ShopFrame key={v.id + name} title={`${name} version`} patch={p} page={page} scale={0.66} className="h-[500px] rounded-lg border border-line" /></figure>
        ))}
      </div>
      <p className="mt-2 text-sm text-soft">Both previews are live. Click through them.</p>
      <div className="mt-8 grid gap-8 xl:grid-cols-[1.5fr_1fr]">
        <section className="min-w-0"><h3 className="mb-2 font-medium">Code changes</h3><Diff diff={v.diff} /></section>
        <section><h3 className="mb-2 font-medium">Checks</h3>
          <ul className="text-sm">{v.checks.map((c) => <li key={c.name} className="flex gap-2 py-1">{c.pass ? <Check size={16} className="mt-0.5 shrink-0 text-good" aria-label="Passed" /> : <X size={16} className="mt-0.5 shrink-0 text-bad" aria-label="Failed" />}<span>{c.name}{c.detail && <span className="block text-bad">{c.detail}</span>}</span></li>)}
            {v.status === 'generated' && <li className="py-1 text-soft">Running the shop in the sandbox&hellip;</li>}</ul>
          <p className="mt-2 text-sm text-soft">These show that the change works. Only people can show whether it is easier to use.</p>
        </section>
      </div>
      {hypothesis && <section className="mt-8"><h3 className="font-medium">Why this change</h3><p className="mb-2 text-soft">{hypothesis.code}: {hypothesis.statement}</p><EvidenceList items={evidence} studyId={studyId} limit={4} /></section>}
      {error && <div className="mt-4"><Note tone="bad">{error}</Note></div>}
      <div className="sticky bottom-0 z-10 mt-8 flex flex-wrap items-center gap-2 border-t border-line bg-white py-4">
        {['validated', 'generated', 'invalid'].includes(v.status) && <>
          <Button look="primary" disabled={v.status !== 'validated' || !!busy} onClick={() => decide('approve')}>Approve for participants</Button>
          <Button disabled={!!busy} onClick={() => decide('regenerate')}>{busy === 'regenerate' ? 'Generating' : 'Try another version'}</Button>
          <Button look="danger" disabled={!!busy} onClick={() => decide('reject')}>Reject</Button>
          {v.engine !== 'rules' && <input className="input max-w-64" placeholder="Feedback for the next version" value={feedback} onChange={(e) => setFeedback(e.target.value)} />}
        </>}
        {['superseded', 'rejected'].includes(v.status) && <Button disabled={!!busy} onClick={() => decide('restore')}>Go back to this version</Button>}
        {extra}
      </div>
    </article>
  );
}
