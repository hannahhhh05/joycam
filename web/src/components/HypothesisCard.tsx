import type { Finding, Hypothesis } from '../lib/types';
import EvidenceList from './EvidenceList';
import { Confidence, Status } from './ui';
import type { ReactNode } from 'react';

export default function HypothesisCard({ h, finding, studyId, actions, open = false }: { h: Hypothesis; finding?: Finding; studyId?: string; actions?: ReactNode; open?: boolean }) {
  const pick = (ids: string[]) => ids.map((id) => finding?.evidence.find((e) => e.eid === id)).filter((e) => !!e);
  return (
    <details open={open} className="group border-t border-line py-4">
      <summary className="grid cursor-pointer list-none grid-cols-[2.5rem_1fr] gap-x-3 [&::-webkit-details-marker]:hidden">
        <span className="font-mono text-sm text-interpreted">{h.code}</span>
        <span><span className="font-medium group-hover:underline group-hover:decoration-line-strong group-hover:underline-offset-4">{h.statement}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1"><Confidence value={h.confidence} band={h.band} /><span className="text-sm text-soft">{h.n_sessions} supporting session{h.n_sessions === 1 ? '' : 's'}, {h.contradicting.length} point{h.contradicting.length === 1 ? '' : 's'} against</span>{h.status !== 'open' && <Status value={h.status} />}</span></span>
      </summary>
      <div className="mt-4 grid gap-6 pl-0 sm:pl-[3.25rem] xl:grid-cols-2">
        <section><h4 className="text-sm font-medium">Evidence for</h4><EvidenceList items={pick(h.supporting)} studyId={studyId} limit={4} /></section>
        <section><h4 className="text-sm font-medium">Evidence against</h4><EvidenceList items={pick(h.contradicting)} studyId={studyId} limit={4} /></section>
        <section><h4 className="text-sm font-medium">How to prove it wrong</h4><p className="text-sm text-soft">{h.validation}</p></section>
        <section><h4 className="text-sm font-medium">What else could explain it</h4><ul className="list-disc pl-4 text-sm text-soft">{h.alternatives.map((a) => <li key={a}>{a}</li>)}</ul></section>
        {h.history.length > 0 && <section className="xl:col-span-2"><h4 className="text-sm font-medium">Revisions</h4>{h.history.map((r, i) => <p key={i} className="text-sm text-soft">{r.from !== undefined && `${Math.round(r.from * 100)}% to ${Math.round(r.to! * 100)}%. `}{r.text}</p>)}</section>}
        {actions && <div className="xl:col-span-2">{actions}</div>}
      </div>
    </details>
  );
}
