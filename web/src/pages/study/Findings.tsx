import EvidenceList from '../../components/EvidenceList';
import { Empty, Head, LinkButton, Tag } from '../../components/ui';
import type { PageProps } from './Overview';

export function Findings({ ws }: PageProps) {
  const id = ws.study.id;
  if (!ws.findings.length) return <><Head title="Findings" /><Empty title="No findings yet" action={<LinkButton to={`/app/${id}`}>Go to overview</LinkButton>}>Findings appear after the agent has read at least one finished session with friction in it.</Empty></>;
  return (
    <><Head title="Findings">What happened and where, in order of severity. Explanations are kept separate, under Hypotheses.</Head>
      {ws.findings.map((f) => {
        const rivals = ws.hypotheses.filter((h) => h.finding_id === f.id);
        const notes = f.evidence.filter((e) => e.tag !== 'completed');
        return (
          <article key={f.id} className="grid gap-x-10 gap-y-4 border-t border-line py-7 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{f.title}</h2>
              <p className="mt-1 text-soft">{f.summary}</p>
              {!f.sufficient && <p className="mt-2"><Tag tone="warn">Not enough sessions</Tag></p>}
              {f.components.length > 0 && <p className="mt-3 text-sm"><span className="text-soft">Components: </span><span className="font-mono text-[13px]">{f.components.join(', ')}</span></p>}
              <LinkButton size="sm" className="mt-4" to={`/app/${id}/hypotheses#${f.id}`}>{rivals.length} possible explanation{rivals.length === 1 ? '' : 's'}</LinkButton>
            </div>
            <EvidenceList items={[...notes].sort((a, b) => Number(b.type === 'reported') - Number(a.type === 'reported'))} studyId={id} />
          </article>
        );
      })}
    </>
  );
}
