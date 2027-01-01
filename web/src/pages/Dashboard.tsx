import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AgentLog from '../components/AgentLog';
import { Empty, Head, LinkButton, Tag } from '../components/ui';
import { api } from '../lib/api';
import type { Run, Step, Study } from '../lib/types';

export default function Dashboard({ studies }: { studies: Study[] }) {
  const [recent, setRecent] = useState<Step[]>([]);
  const latest = studies[0]?.id;
  useEffect(() => { if (latest) api<{ runs: Run[] }>('GET', `/studies/${latest}/runs`).then((r) => setRecent((r.runs[0]?.steps ?? []).slice(-5).reverse()), () => {}); }, [latest]);
  return (
    <>
      <Head title="Studies" actions={<LinkButton to="/app/new" look="primary">New study</LinkButton>} />
      {studies.length === 0 ? <Empty title="No studies yet" action={<LinkButton to="/app/new">New study</LinkButton>}>Create one, share its link and come back once a few people have taken part.</Empty> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-soft"><tr>{['Study', 'Sessions', 'Friction', 'Open hypotheses', 'To approve', 'Experiments'].map((h) => <th key={h} className="pb-2 pr-4 font-normal">{h}</th>)}</tr></thead>
          <tbody className="tabular-nums">{studies.map((s) => (
            <tr key={s.id} className="border-t border-line align-top hover:bg-wash">
              <td className="py-3 pr-4"><Link to={`/app/${s.id}`} className="text-[15px] font-medium hover:underline">{s.name}</Link> {s.kind === 'sample' && <Tag tone="warn">Demonstration data</Tag>}{s.kind === 'try' && <Tag>Walkthrough</Tag>}<p className="max-w-md text-soft">{s.objective}</p></td>
              <td className="py-3">{s.counts.sessions}{s.counts.active > 0 && <span className="text-observed"> +{s.counts.active} live</span>}</td><td className="py-3">{s.counts.frictions}</td><td className="py-3">{s.counts.open_hypotheses}</td><td className="py-3">{s.counts.awaiting_approval}</td><td className="py-3">{s.counts.experiments}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {recent.length > 0 && <section className="mt-12 max-w-2xl"><h2 className="mb-4 font-semibold">Latest agent activity, {studies[0].name}</h2><AgentLog steps={recent} /></section>}
    </>
  );
}
