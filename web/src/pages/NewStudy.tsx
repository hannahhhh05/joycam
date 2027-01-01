import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Head, Note } from '../components/ui';
import { api } from '../lib/api';
import type { Study } from '../lib/types';

const METRICS = [['completion', 'Task completion'], ['time_s', 'Time on task'], ['wasted_clicks', 'Clicks with no effect'], ['nav_errors', 'Navigation errors'], ['validation_errors', 'Form errors'], ['help_requests', 'Help requests'], ['ease', 'Self-reported ease']];
const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="grid gap-x-8 gap-y-1.5 border-t border-line py-5 md:grid-cols-[14rem_1fr]"><span><span className="font-medium">{label}</span>{hint && <span className="block text-sm text-soft">{hint}</span>}</span><span>{children}</span></label>;

export default function NewStudy() {
  const go = useNavigate();
  const [error, setError] = useState('');
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => Number(f.get(k));
    try {
      const s = await api<Study>('POST', '/studies', {
        name: f.get('name'), objective: f.get('objective'), task: { title: f.get('title'), instructions: f.get('instructions') }, metrics: f.getAll('metrics'),
        settings: { interview_mode: f.get('mode'), cooldown_s: num('cooldown'), max_questions: num('questions'), min_severity: num('severity'), min_sessions: num('min'), target_per_arm: num('target'), retention_days: num('retention'), max_iterations: num('iterations') },
      });
      go(`/app/${s.id}`);
    } catch (err) { setError((err as Error).message); }
  }
  const n = (name: string, value: number, min: number, max: number) => <input className="input max-w-28" type="number" name={name} defaultValue={value} min={min} max={max} required />;
  return (
    <form onSubmit={save} className="max-w-3xl">
      <Head title="New study">Studies run on the built-in demo shop. Recording other sites is not supported yet.</Head>
      <Row label="Name"><input className="input" name="name" required minLength={3} maxLength={160} defaultValue="Desk lamp checkout" /></Row>
      <Row label="Research objective" hint="What you want to learn"><textarea className="input" name="objective" rows={2} defaultValue="Find what stops first-time visitors from finishing an order." /></Row>
      <Row label="Task title"><input className="input" name="title" required minLength={3} defaultValue="Buy a desk lamp" /></Row>
      <Row label="Instructions" hint="Describe the goal, not the steps"><textarea className="input" name="instructions" rows={3} required defaultValue="You have $80 to spend, including delivery. Find a lamp you like and order it. The shop is not real, so use the details provided." /></Row>
      <fieldset className="grid gap-x-8 gap-y-2 border-t border-line py-5 md:grid-cols-[14rem_1fr]"><legend className="sr-only">Success metrics</legend><span className="font-medium">Success metrics</span><div className="grid gap-1.5 sm:grid-cols-2">{METRICS.map(([k, l], i) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="metrics" value={k} defaultChecked={i < 3} className="accent-ink" />{l}</label>)}</div></fieldset>
      <Row label="AI interviewer" hint="When it may ask questions"><select className="input max-w-xs" name="mode"><option value="live">During the task</option><option value="post_task">After the task only</option><option value="off">Never</option></select></Row>
      <details className="border-t border-line py-5"><summary className="cursor-pointer font-medium">Interview, evidence and privacy limits</summary><div className="mt-3">
        <Row label="Seconds between questions">{n('cooldown', 40, 5, 600)}</Row>
        <Row label="Questions per session">{n('questions', 3, 0, 10)}</Row>
        <Row label="Interrupt only for"><select className="input max-w-xs" name="severity" defaultValue="2"><option value="1">Any friction</option><option value="2">Medium friction and above</option><option value="3">Severe friction only</option></select></Row>
        <Row label="Affected sessions needed" hint="Before the agent may change anything">{n('min', 3, 1, 100)}</Row>
        <Row label="People per version" hint="Planned experiment size">{n('target', 20, 2, 5000)}</Row>
        <Row label="Experiments before stopping">{n('iterations', 3, 1, 10)}</Row>
        <Row label="Delete sessions after" hint="Days">{n('retention', 30, 1, 365)}</Row>
      </div></details>
      {error && <Note tone="bad">{error}</Note>}
      <div className="border-t border-line py-5"><Button type="submit" look="primary">Create study</Button></div>
    </form>
  );
}
