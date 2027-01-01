import { useEffect, useState } from 'react';
import AgentLog from '../../components/AgentLog';
import { Empty, Head, Loading, Status } from '../../components/ui';
import { api } from '../../lib/api';
import type { Run } from '../../lib/types';
import { Loop, type PageProps } from './Overview';

export function Activity({ ws }: PageProps) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  useEffect(() => { api<{ runs: Run[] }>('GET', `/studies/${ws.study.id}/runs`).then((r) => setRuns(r.runs), () => setRuns([])); }, [ws]);
  return (
    <><Head title="Agent activity">Every tool call the agent made, with its input, output and duration.</Head>
      {!runs ? <Loading /> : !runs.length ? <Empty title="The agent has not run">Start it from the overview.</Empty> : runs.map((r) => (
        <section key={r.id} className="mb-12 border-t border-line pt-5">
          <div className="mb-3 flex items-center gap-2"><h2 className="font-semibold">Run {r.id.slice(-4)}</h2><Status value={r.status} /></div>
          <Loop run={r} /><p className="my-4 max-w-[75ch] text-soft">{r.message}</p>
          <AgentLog steps={r.steps ?? []} detail />
        </section>
      ))}
    </>
  );
}
