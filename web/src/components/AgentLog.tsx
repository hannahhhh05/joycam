import type { Step } from '../lib/types';
import { Tag, engineName } from './ui';

const TOOLS: Record<string, string> = { list_sessions: 'Read sessions', detect_friction: 'Detect friction', build_evidence: 'Gather evidence', write_findings: 'Write findings', generate_hypotheses: 'Generate hypotheses', read_component: 'Read source', propose_change: 'Propose change', check_source: 'Check source', run_in_sandbox: 'Run in sandbox', record_decision: 'Record decision', create_experiment: 'Create experiment', check_enrolment: 'Check enrolment', analyse_experiment: 'Analyse results', revise_hypotheses: 'Revise hypotheses' };

export default function AgentLog({ steps, detail = false }: { steps: Step[]; detail?: boolean }) {
  return (
    <ol>
      {steps.map((s) => (
        <li key={s.id} className="grid grid-cols-[14px_1fr] gap-3 motion-safe:animate-[rise_.25s_ease-out]">
          <span className="flex flex-col items-center"><i className={`mt-2 size-2 shrink-0 rounded-full ${s.status === 'error' ? 'bg-bad' : 'bg-ink'}`} /><i className="w-px flex-1 bg-line" /></span>
          <div className="min-w-0 pb-4">
            <p className="flex flex-wrap items-baseline gap-x-2"><span className="font-medium">{TOOLS[s.tool] ?? s.tool}</span>{s.status === 'error' && <Tag tone="bad">Failed</Tag>}{detail && <span className="font-mono text-xs text-soft">{s.ms} ms{s.tokens ? `, ${s.tokens.toLocaleString()} tokens` : ''}, {engineName(s.engine).toLowerCase()}</span>}</p>
            <p className="text-sm text-soft">{s.summary}</p>
            {detail && <details className="mt-1 text-xs"><summary className="cursor-pointer text-soft hover:text-ink">Input and output</summary><pre className="mt-1 max-h-64 overflow-auto rounded-md bg-wash p-3 font-mono leading-5">{JSON.stringify({ tool: s.tool, state: s.state, input: s.input, output: s.output }, null, 2)}</pre></details>}
          </div>
        </li>
      ))}
    </ol>
  );
}
