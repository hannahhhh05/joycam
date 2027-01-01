import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import type { Run, Step, Workspace } from './types';

export function useWorkspace(studyId: string | undefined) {
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const reload = useCallback(async () => {
    if (!studyId) return;
    try { setData(await api<Workspace>('GET', `/studies/${studyId}/workspace`)); setError(null); } catch (e) { setError(e as ApiError); }
  }, [studyId]);
  useEffect(() => { setData(null); void reload(); }, [reload]);
  return { data, error, reload };
}

/** Advances the agent one transition at a time until it finishes or needs a person. */
export async function runAgent(studyId: string, onStep: (run: Run, steps: Step[]) => void, pace = 0): Promise<Run> {
  let run = await api<Run>('POST', `/studies/${studyId}/runs`);
  for (let i = 0; i < 15; i++) {
    const r = await api<{ run: Run; steps: Step[] }>('POST', `/runs/${run.id}/advance`);
    run = r.run;
    onStep(run, r.steps);
    if (run.status !== 'running') break;
    if (pace) await new Promise((ok) => setTimeout(ok, pace));
  }
  return run;
}
