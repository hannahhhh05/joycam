import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { startEngine, useEngine } from '../lib/api';

const styles = {
  primary: 'bg-ink text-white border-ink hover:bg-black',
  plain: 'bg-white text-ink border-line-strong hover:bg-wash',
  quiet: 'border-transparent text-soft hover:text-ink hover:bg-wash',
  danger: 'bg-white text-bad border-line-strong hover:bg-bad-wash',
};
const shape = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition-colors disabled:opacity-45 disabled:pointer-events-none';
const sizes = { md: 'h-9 px-3.5 text-sm', sm: 'h-7 px-2.5 text-[13px]', lg: 'h-11 px-5 text-[15px]' };
type Look = { look?: keyof typeof styles; size?: keyof typeof sizes };

export const Button = ({ look = 'plain', size = 'md', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & Look) =>
  <button type="button" {...p} className={`${shape} ${styles[look]} ${sizes[size]} ${className}`} />;
export const LinkButton = ({ to, look = 'plain', size = 'md', className = '', children, onPointerEnter, target }: { to: string; children: ReactNode; className?: string; onPointerEnter?: () => void; target?: string } & Look) =>
  <Link to={to} target={target} onPointerEnter={onPointerEnter} onFocus={onPointerEnter} className={`${shape} ${styles[look]} ${sizes[size]} ${className}`}>{children}</Link>;

/** Where a statement came from. These three colours mean the same thing everywhere in the product. */
export const SOURCE = {
  observed: { label: 'Observed', text: 'text-observed', bg: 'bg-observed', wash: 'bg-observed-wash' },
  reported: { label: 'Reported', text: 'text-reported', bg: 'bg-reported', wash: 'bg-reported-wash' },
  interpreted: { label: 'AI interpretation', text: 'text-interpreted', bg: 'bg-interpreted', wash: 'bg-interpreted-wash' },
  visual: { label: 'Camera', text: 'text-soft', bg: 'bg-faint', wash: 'bg-wash' },
} as const;
export const Source = ({ kind }: { kind: keyof typeof SOURCE }) =>
  <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${SOURCE[kind].text}`}><i className={`size-1.5 rounded-full ${SOURCE[kind].bg}`} />{SOURCE[kind].label}</span>;

const tones = { neutral: 'bg-wash text-soft', good: 'bg-good-wash text-good', warn: 'bg-reported-wash text-reported', bad: 'bg-bad-wash text-bad', info: 'bg-observed-wash text-observed' };
export const Tag = ({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) =>
  <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
export const statusTone = (s: string): keyof typeof tones =>
  ['completed', 'approved', 'supported', 'complete', 'done', 'improved', 'validated'].includes(s) ? 'good'
    : ['abandoned', 'invalid', 'failed', 'error', 'worse'].includes(s) ? 'bad'
      : ['waiting', 'testing', 'generated', 'insufficient'].includes(s) ? 'warn' : ['running', 'active'].includes(s) ? 'info' : 'neutral';
export const Status = ({ value }: { value: string }) => <Tag tone={statusTone(value)}>{value[0].toUpperCase() + value.slice(1)}</Tag>;

export const Head = ({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
    <div className="min-w-0"><h1 className="text-xl font-semibold tracking-tight">{title}</h1>{children && <div className="mt-1 max-w-[68ch] text-soft">{children}</div>}</div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);
export const Empty = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="rounded-lg border border-dashed border-line-strong px-6 py-12 text-center"><p className="font-medium">{title}</p><p className="mx-auto mt-1 max-w-[52ch] text-soft">{children}</p>{action && <div className="mt-4 flex justify-center gap-2">{action}</div>}</div>
);
export const Note = ({ tone = 'neutral', children }: { tone?: 'neutral' | 'warn' | 'bad'; children: ReactNode }) =>
  <div role={tone === 'bad' ? 'alert' : undefined} className={`rounded-md px-3.5 py-2.5 text-sm ${tone === 'warn' ? 'bg-reported-wash text-reported' : tone === 'bad' ? 'bg-bad-wash text-bad' : 'bg-wash text-soft'}`}>{children}</div>;
export const Spinner = () => <span aria-hidden className="inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-ink motion-reduce:animate-none" />;

export function EngineStatus() {
  const e = useEngine();
  if (e.status === 'failed') return <Note tone="bad">The research engine did not start ({e.text}). Check your connection. <button className="underline" onClick={() => startEngine().catch(() => {})}>Try again</button></Note>;
  if (e.status !== 'starting') return null;
  return <p role="status" className="flex items-center gap-2 text-sm text-soft"><Spinner />{e.text}. The first visit takes a few seconds.</p>;
}
export const Loading = () => <div className="py-16"><EngineStatus /><p className="mt-2 flex items-center gap-2 text-sm text-soft"><Spinner />Loading</p></div>;

export const Confidence = ({ value, band }: { value: number; band: string }) => (
  <span className="inline-flex items-center gap-2 text-sm" title="Weighs the evidence for and against, capped by how many sessions support it">
    <span className="h-1.5 w-16 overflow-hidden rounded-full bg-line"><i className="block h-full rounded-full bg-interpreted" style={{ width: `${value * 100}%` }} /></span>
    <span className="tabular-nums">{Math.round(value * 100)}%</span><span className="text-soft">{band === 'insufficient' ? 'too few sessions' : band}</span>
  </span>
);
export const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export const PAGES: Record<string, string> = { shop: 'Product list', product: 'Product page', cart: 'Cart', account: 'Account step', checkout: 'Checkout', done: 'Confirmation' };
export const engineName = (e: string) => (e === 'rules' ? 'Rule-based engine' : e);
