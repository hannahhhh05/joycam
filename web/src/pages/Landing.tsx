import { useEffect, useState, type ReactNode } from 'react';
import Diff from '../components/Diff';
import ShopFrame from '../components/ShopFrame';
import { Confidence, LinkButton, Source, clock } from '../components/ui';
import { BASE, startEngine } from '../lib/api';
import { PAGE_OF } from '../lib/shop';
import type { Evidence } from '../lib/types';

type Highlights = {
  study: string; sessions: number; abandoned: number; finding: string; evidence: Evidence[];
  hypotheses: { code: string; statement: string; confidence: number; band: string }[];
  variant: { title: string; explanation: string; file: string; after: string; diff: string };
  result: { text: string; control: number; variant: number; n: number; ci: [number, number] };
  trace: { total: number; items: { t: number; kind: string; text: string }[] };
};
const REPO = 'https://github.com/hannahhhh05/joycam';
const warm = () => void startEngine().catch(() => {});

function Trace({ trace }: { trace: Highlights['trace'] }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setAt(trace.items.length);
    const id = setInterval(() => setAt((n) => (n > trace.items.length + 4 ? 0 : n + 1)), 1100);
    return () => clearInterval(id);
  }, [trace]);
  return (
    <ol className="min-h-[21rem] font-mono text-[13px] leading-6">
      {trace.items.map((x, i) => <li key={i} className={`grid grid-cols-[3rem_0.5rem_1fr] items-baseline gap-x-3 py-1 transition-opacity duration-300 ${i < at ? '' : 'opacity-15'}`}><span className="text-soft">{clock(x.t)}</span><i className={`size-1.5 self-center rounded-full ${x.kind === 'friction' ? 'bg-bad' : x.kind === 'reported' ? 'bg-reported' : 'bg-observed'}`} /><span className={x.kind === 'friction' ? 'font-medium' : ''}>{x.text}</span></li>)}
    </ol>
  );
}
const Part = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="grid gap-x-12 gap-y-5 border-t border-line py-14 lg:grid-cols-[19rem_minmax(0,1fr)]"><div><h3 className="text-lg font-semibold tracking-tight">{title}</h3><p className="mt-2 text-soft">{text}</p></div><div className="min-w-0">{children}</div></section>
);

export default function Landing() {
  const [h, setH] = useState<Highlights | null>(null);
  useEffect(() => { fetch(BASE + 'highlights.json').then((r) => (r.ok ? r.json() : null)).then(setH, () => {}); }, []);
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex items-center justify-between py-5"><span className="text-lg font-semibold tracking-tight">JoyCam</span><nav className="flex items-center gap-1"><a className="hidden px-3 text-sm text-soft hover:text-ink sm:block" href={REPO}>Source code</a><LinkButton look="quiet" to="/app" onPointerEnter={warm}>Sample study</LinkButton></nav></header>
      <div className="grid items-center gap-x-14 gap-y-12 pb-20 pt-12 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <h1 className="text-[2.6rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[3.25rem]">Find out why people give up. Then test the fix.</h1>
          <p className="mt-5 max-w-[34rem] text-lg text-soft">JoyCam is a research agent that works like a debugger. It watches people use your product, weighs rival explanations for what went wrong, writes a change to the code and runs an experiment to see whether it helped.</p>
          <div className="mt-8 flex flex-wrap gap-2.5"><LinkButton to="/try" look="primary" size="lg" onPointerEnter={warm}>Try JoyCam</LinkButton><LinkButton to="/app" size="lg" onPointerEnter={warm}>Explore the sample study</LinkButton></div>
          <p className="mt-4 text-sm text-soft">Two minutes. No account, and no camera needed.</p>
        </div>
        {h && <figure className="rounded-xl border border-line bg-wash p-5 sm:p-6"><Trace trace={h.trace} /><figcaption className="mt-4 border-t border-line pt-3 text-sm text-soft">One simulated session from the sample study</figcaption></figure>}
      </div>
      {h && (
        <>
          <div className="border-t border-line py-14"><h2 className="max-w-[24ch] text-3xl font-semibold tracking-[-0.02em]">One problem, followed from first click to result</h2><p className="mt-3 max-w-[62ch] text-soft">Everything below comes from the sample study. Its participants are simulated by a script that operates the real shop, so read it as a demonstration and not as research.</p></div>
          <Part title="It collects evidence" text="Behaviour, the person’s own words and optional camera notes share one timeline. Each item stays labelled by where it came from and links back to the recording.">
            <p className="mb-3 font-medium">{h.finding}</p><ul>{h.evidence.map((e) => <li key={e.eid} className="grid grid-cols-[6.5rem_1fr] gap-3 border-t border-line py-2.5"><Source kind={e.type} /><span>{e.text}</span></li>)}</ul>
          </Part>
          <Part title="It argues with itself" text="Every finding gets several explanations, including that nothing is wrong. Evidence against counts as much as evidence for, and a few sessions can only earn limited confidence.">
            {h.hypotheses.map((x) => <div key={x.code} className="grid gap-x-6 gap-y-1 border-t border-line py-3 first:border-t-0 sm:grid-cols-[2.5rem_1fr_auto]"><span className="font-mono text-sm text-interpreted">{x.code}</span><span>{x.statement}</span><Confidence value={x.confidence} band={x.band} /></div>)}
          </Part>
          <Part title="It changes the code" text="The agent reads the component and edits only what the hypothesis calls for. The result runs in a sealed frame, and a person approves it before any participant sees it.">
            <p className="mb-3 font-medium">{h.variant.title}</p><Diff diff={h.variant.diff} />
            <ShopFrame title="The changed shop, live" patch={{ [h.variant.file]: h.variant.after }} page={PAGE_OF[h.variant.file]} scale={0.75} className="mt-4 h-[440px] rounded-lg border border-line" /><p className="mt-2 text-sm text-soft">This is the changed shop, running live.</p>
          </Part>
          <Part title="It checks whether that helped" text="People are randomly given the original or the change. JoyCam does not show a p value or name a winner until the planned number of people have finished.">
            <div className="flex flex-wrap gap-x-14 gap-y-4"><div><p className="text-5xl font-semibold tracking-tight">{Math.round(h.result.control * 100)}%</p><p className="text-soft">finished with the original</p></div><div><p className="text-5xl font-semibold tracking-tight">{Math.round(h.result.variant * 100)}%</p><p className="text-soft">finished with the change</p></div></div>
            <p className="mt-5 max-w-[60ch]">{h.result.text} The difference could be anywhere from {Math.round(h.result.ci[0] * 100)} to {Math.round(h.result.ci[1] * 100)} points, with {h.result.n} simulated participants per version.</p>
          </Part>
        </>
      )}
      <section className="grid gap-x-12 gap-y-8 border-t border-line py-14 md:grid-cols-3">
        {[['What the camera can and cannot say', 'It notes head turns and distance from the screen. It does not guess at emotions, and a camera note can never create a finding by itself.'], ['Where your data goes', 'On this site the whole backend runs inside your browser. Your session is stored on your device and you can delete it. If you turn on voice, your browser may send audio to its own transcription service.'], ['What is automated here', 'This public version reasons with transparent rules and a fixed set of code edits. A self-hosted server with an Anthropic key uses Claude for the questions, hypotheses and code.']].map(([t, x]) => <div key={t}><h3 className="font-semibold">{t}</h3><p className="mt-1.5 text-soft">{x}</p></div>)}
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-8 text-sm text-soft"><span>JoyCam</span><a className="hover:text-ink" href={REPO}>Source code on GitHub</a></footer>
    </div>
  );
}
