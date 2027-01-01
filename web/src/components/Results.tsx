import { useState } from 'react';
import type { Comparison, Experiment } from '../lib/types';
import { Note, Status } from './ui';

export const format = (kind: string, v: number | null | undefined, signed = false) => {
  if (v === null || v === undefined) return 'n/a';
  const s = signed && v > 0 ? '+' : '';
  return kind === 'rate' ? `${s}${Math.round(v * 100)}${signed ? ' pts' : '%'}` : `${s}${Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1)}`;
};

/** Difference from the original with its interval. Crossing the zero line means no difference can be claimed. */
function Interval({ c, kind, span }: { c: Comparison; kind: string; span: number }) {
  const [hover, setHover] = useState(false);
  const x = (v: number) => 50 + (Math.max(-span, Math.min(span, v)) / span) * 46;
  return (
    <div className="relative h-9" tabIndex={0} aria-label={`Difference ${format(kind, c.diff, true)}, interval ${format(kind, c.ci[0], true)} to ${format(kind, c.ci[1], true)}`}
      onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
      <i className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
      <i className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded bg-observed" style={{ left: `${x(c.ci[0])}%`, width: `${x(c.ci[1]) - x(c.ci[0])}%` }} />
      <i className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-observed ring-2 ring-white" style={{ left: `${x(c.diff)}%` }} />
      {hover && <span role="tooltip" className="absolute bottom-full left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs text-white">{format(kind, c.diff, true)}, 95% interval {format(kind, c.ci[0], true)} to {format(kind, c.ci[1], true)}. {c.test}, {c.effect_name} {c.effect.toFixed(2)}</span>}
    </div>
  );
}

export default function Results({ e }: { e: Experiment }) {
  const r = e.result;
  const arms = Object.fromEntries(e.arms.map((a) => [a.key, a]));
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold tracking-tight">{e.name}</h2><Status value={e.status} /></div>
      <p className={`mt-3 text-[17px] font-medium ${r.decision.verdict === 'improved' ? 'text-good' : ''}`}>{r.decision.text}</p>
      {e.synthetic && <div className="mt-3"><Note tone="warn">{e.human ? 'Some' : 'All'} of these participants were simulated by a script. The numbers show how the analysis works, not how people behave.</Note></div>}
      <div className="mt-6 grid gap-x-10 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
        {e.arms.map((a) => {
          const n = r.counts[a.key];
          const s = r.summaries[a.key][r.primary];
          return (
            <div key={a.key} className="border-t border-line pt-3">
              <p className="font-medium">{a.label}</p>
              <p className="mt-1 text-3xl font-semibold tracking-tight">{format(r.metrics[r.primary].kind, s.value)}</p>
              <p className="text-sm text-soft">{r.metrics[r.primary].label}{s.ci && `, 95% interval ${format(r.metrics[r.primary].kind, s.ci[0])} to ${format(r.metrics[r.primary].kind, s.ci[1])}`}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><i className="block h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (n / r.target) * 100)}%` }} /></div>
              <p className="mt-1 text-sm text-soft">{n} of {r.target} sessions recorded, {e.exposure[a.key].exposed} of {e.exposure[a.key].assigned} reached the changed page</p>
            </div>
          );
        })}
      </div>
      {e.arms.slice(1).map((arm) => {
        const rows = r.comparisons.filter((c) => c.arm === arm.key);
        return (
          <div key={arm.key} className="mt-9 overflow-x-auto">
            <h3 className="mb-2 font-medium">{arms[arm.key].label}, compared with the original</h3>
            <table className="w-full min-w-[680px] text-sm">
              <thead className="text-left text-soft"><tr><th className="py-2 font-normal">Metric</th><th className="font-normal">Original</th><th className="font-normal">Change</th><th className="w-[34%] font-normal"><span className="flex justify-between px-2"><span>Lower</span><span>Higher</span></span></th><th className="pl-4 font-normal">Effect size</th><th className="font-normal">p</th></tr></thead>
              <tbody>{rows.map((c) => {
                const m = r.metrics[c.metric];
                const p = c.p_adjusted ?? c.p;
                return (
                  <tr key={c.metric} className="border-t border-line tabular-nums">
                    <td className="py-1 pr-3"><span className={c.primary ? 'font-medium' : ''}>{m.label}</span>{c.primary && <span className="block text-xs text-soft">Primary</span>}</td>
                    <td>{format(m.kind, r.summaries.control[c.metric].value)}</td><td>{format(m.kind, r.summaries[arm.key][c.metric].value)}</td>
                    <td><Interval c={c} kind={m.kind} span={m.kind === 'rate' ? 1 : Math.max(Math.abs(c.ci[0]), Math.abs(c.ci[1]), 0.5) * 1.1} /></td>
                    <td className="pl-4">{c.effect.toFixed(2)}</td><td>{p === null ? 'Not tested yet' : p < 0.001 ? '<0.001' : p.toFixed(3)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        );
      })}
      <p className="mt-4 max-w-[75ch] text-sm text-soft">
        {r.ready ? 'Only the primary metric decides the outcome. The others are exploratory and are not corrected for multiple testing.' : 'P values stay hidden until every version reaches its planned size, so nobody stops early on a lucky result.'}
        {r.planning?.detectable_lift ? ` With ${r.target} people per version, this test can reliably detect an improvement of about ${Math.round(r.planning.detectable_lift * 100)} points or more.` : r.planning ? ` With ${r.target} people per version, this test may miss real improvements.` : ''}
      </p>
    </section>
  );
}
