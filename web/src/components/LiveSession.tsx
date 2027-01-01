import { Camera, HelpCircle, Mic } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { api } from '../lib/api';
import { Recorder } from '../lib/recorder';
import type { Interview, Joined, TrackEvent } from '../lib/types';
import ShopFrame from './ShopFrame';
import { Button, Note, Spinner, clock } from './ui';

export type Permissions = { camera: boolean; microphone: boolean };
type Props = { task: { title: string; instructions: string }; join: Promise<Joined>; patch?: Record<string, string>; permissions: Permissions; onFinished: (r: { joined: Joined; status: string; questions: Interview[] }) => void };

export const SAMPLE = [['Name', 'Sam Rivera'], ['Address', '12 Hill Street'], ['Postcode', '179102'], ['Phone', '91234567'], ['Email', 'sam@example.com'], ['Password', 'any 8 characters']];

export default function LiveSession({ task, join, patch, permissions, onFinished }: Props) {
  const [recorder, setRecorder] = useState<Recorder | null>(null);
  const [question, setQuestion] = useState<Interview | null>(null);
  const [queued, setQueued] = useState<Interview | null>(null);
  const [draft, setDraft] = useState('');
  const [stats, setStats] = useState({ events: 0, frictions: 0 });
  const [elapsed, setElapsed] = useState(0);
  const [camera, setCamera] = useState(permissions.camera ? 'Starting camera' : '');
  const [voice, setVoice] = useState(permissions.microphone ? 'Starting microphone' : '');
  const [ending, setEnding] = useState(false);
  const [hint, setHint] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const page = useRef('shop');
  const lastTyped = useRef(0);
  const ended = useRef(false);

  useEffect(() => {
    const r = new Recorder(join, (reply) => {
      setStats((s) => ({ ...s, frictions: reply.frictions.length }));
      if (reply.question) setQueued(reply.question);
    });
    setRecorder(r);
    const stops: (() => void)[] = [];
    let gone = false;
    const keep = (stop: () => void) => (gone ? stop() : stops.push(stop));
    if (permissions.camera) {
      import('../lib/vision').then(({ startVision }) => startVision(video.current!, r.clock, (o) => r.add({ t: Math.round(o.t), type: 'visual', page: page.current, component: '', data: { text: o.text, yaw: o.yaw, pitch: o.pitch } }), setCamera))
        .then(keep).catch((e) => setCamera(e?.name === 'NotAllowedError' ? 'Camera access was declined. The session continues without it.' : 'No camera available. The session continues without it.'));
    }
    if (permissions.microphone) {
      import('../lib/voice').then(({ startVoice, voiceSupported }) => {
        if (!voiceSupported) return setVoice('This browser cannot transcribe speech. You can type answers instead.');
        keep(startVoice(r.clock, (text, t) => r.add({ t: Math.round(t), type: 'speech', page: page.current, component: '', data: { text } }), setVoice));
      });
    }
    const timer = setInterval(() => setElapsed(r.clock()), 1000);
    return () => { gone = true; r.cancel(); clearInterval(timer); stops.forEach((s) => s()); };
  }, []);

  // Hold a question back until the person has stopped typing for a moment.
  const showQuestion = useEffectEvent(() => {
    if (queued && !question && Date.now() - lastTyped.current > 2500) { setQuestion(queued); setQueued(null); setDraft(''); }
  });
  useEffect(() => { const t = setInterval(showQuestion, 500); return () => clearInterval(t); }, []);

  async function finish(status: 'completed' | 'abandoned') {
    if (ended.current || !recorder) return;
    ended.current = true;
    setEnding(true);
    const duration = recorder.clock();
    recorder.add({ t: duration, type: 'task', page: page.current, component: '', data: { status } });
    try {
      const joined = await join;
      await recorder.finish();
      const r = await api<{ questions: Interview[] }>('POST', `/sessions/${joined.session_id}/complete`, { status, duration_ms: duration }, joined.token);
      onFinished({ joined, status, questions: r.questions });
    } catch (e) {
      setError((e as Error).message);
      setEnding(false);
      ended.current = false;
    }
  }

  async function reply(action: 'answer' | 'dismiss' | 'postpone') {
    const q = question!;
    setQuestion(null);
    const joined = await join;
    const r = await api<{ next: Interview | null }>('POST', `/sessions/${joined.session_id}/interview/${q.id}`, { action, text: draft, t: recorder!.clock() }, joined.token).catch(() => null);
    setDraft('');
    if (r?.next) setQuestion(r.next);
  }

  return (
    <div className="grid min-h-0 flex-1 gap-px bg-line lg:grid-cols-[minmax(0,1fr)_320px]">
      {recorder && (
        <ShopFrame title="Oda & Fern demo shop" track start={recorder.start} patch={patch} className="h-[68vh] lg:h-full"
          onMessage={(m) => {
            if (m.type === 'event') {
              const e = m.event as TrackEvent;
              recorder.add(e);
              if (e.type === 'field') lastTyped.current = Date.now();
              if (e.type === 'page') page.current = e.page;
              setStats((s) => ({ ...s, events: s.events + 1 }));
              if (e.type === 'page' && e.page === 'done') setTimeout(() => finish('completed'), 1200);
            }
            if (m.type === 'replay') recorder.addReplay(m.event);
          }} />
      )}
      <aside className="flex flex-col gap-6 overflow-y-auto bg-white p-5 lg:h-full">
        <section>
          <h2 className="font-semibold">{task.title}</h2>
          <p className="mt-1 text-soft">{task.instructions}</p>
          <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Details to use at checkout</summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">{SAMPLE.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="font-mono text-[13px]">{v}</dd></div>)}</dl>
          </details>
        </section>
        {question && (
          <section aria-live="polite" className="rounded-lg border border-line-strong p-4 shadow-sm motion-safe:animate-[rise_.25s_ease-out]">
            <p className="font-medium">{question.question}</p>
            <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void reply('answer'); }}>
              <textarea aria-label="Your answer" autoFocus rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }} className="input" />
              <div className="mt-2 flex gap-1"><Button type="submit" look="primary" size="sm" disabled={!draft.trim()}>Send</Button><Button look="quiet" size="sm" onClick={() => reply('postpone')}>Ask me later</Button><Button look="quiet" size="sm" onClick={() => reply('dismiss')}>Skip</Button></div>
            </form>
          </section>
        )}
        {permissions.camera && <section><video ref={video} muted playsInline aria-label="Your camera preview" className="aspect-[4/3] w-full -scale-x-100 rounded-md bg-wash object-cover" /><p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-soft"><Camera size={14} />{camera}</p></section>}
        {permissions.microphone && <p className="flex items-center gap-1.5 text-[13px] text-soft"><Mic size={14} />{voice}</p>}
        <section className="mt-auto">
          <dl className="mb-4 flex gap-6 text-sm">{[['Time', clock(elapsed)], ['Interactions', stats.events], ['Friction', stats.frictions]].map(([k, v]) => <div key={k}><dt className="text-soft">{k}</dt><dd className="font-mono tabular-nums">{v}</dd></div>)}</dl>
          {hint && <Note>Do whatever you would do on a real site. If you would leave at this point, choose &ldquo;Give up&rdquo;. That is useful too.</Note>}
          {error && <Note tone="bad">{error}</Note>}
          <div className="mt-3 flex gap-2">
            <Button onClick={() => { setHint(true); recorder?.add({ t: recorder.clock(), type: 'help', page: page.current, component: '', data: {} }); }}><HelpCircle size={15} />I&rsquo;m stuck</Button>
            <Button onClick={() => finish('abandoned')} disabled={ending}>{ending ? <><Spinner />Saving</> : 'Give up'}</Button>
          </div>
        </section>
      </aside>
    </div>
  );
}
