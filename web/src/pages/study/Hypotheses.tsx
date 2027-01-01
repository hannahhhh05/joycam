import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import HypothesisCard from '../../components/HypothesisCard';
import { Button, Empty, Head, Note, PAGES, Source, engineName } from '../../components/ui';
import { api } from '../../lib/api';
import type { PageProps } from './Overview';

export function Hypotheses({ ws, reload }: PageProps) {
  const go = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  if (!ws.hypotheses.length) return <><Head title="Hypotheses" /><Empty title="No hypotheses yet">Run the agent from the overview once there are finished sessions.</Empty></>;
  async function build(id: string) {
    setBusy(id); setError('');
    try { const v = await api<{ id: string }>('POST', `/hypotheses/${id}/variants`); await reload(); go(`/app/${ws.study.id}/studio?v=${v.id}`); } catch (e) { setError((e as Error).message); }
    setBusy('');
  }
  return (
    <><Head title="Hypotheses"><span>Competing explanations for each finding. </span><Source kind="interpreted" /><span> by the {engineName(ws.hypotheses[0].engine).toLowerCase()}, from the evidence listed in each one.</span></Head>
      {error && <Note tone="bad">{error}</Note>}
      {ws.findings.map((f) => (
        <section key={f.id} id={f.id} className="mb-10"><h2 className="mb-3 font-semibold">{PAGES[f.page]}<span className="ml-2 font-normal text-soft">{f.title}</span></h2>
          {ws.hypotheses.filter((h) => h.finding_id === f.id).map((h, i) => <HypothesisCard key={h.id} h={h} finding={f} studyId={ws.study.id} open={i === 0 && f === ws.findings[0]}
            actions={h.family !== 'exploration' && <Button size="sm" disabled={!!busy} onClick={() => build(h.id)}>{busy === h.id ? 'Writing the change' : 'Write a change to test this'}</Button>} />)}
        </section>
      ))}
    </>
  );
}
