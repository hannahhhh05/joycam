import { useState } from 'react';
import { api } from '../lib/api';
import type { Interview, Joined } from '../lib/types';
import { Button } from './ui';

/** Closing questions and a single ease rating, after the task is over. */
export default function Wrapup({ joined, questions, onDone }: { joined: Joined; questions: Interview[]; onDone: () => void }) {
  const [queue, setQueue] = useState(questions);
  const [text, setText] = useState('');
  const q = queue[0];
  async function send(action: 'answer' | 'dismiss') {
    const r = await api<{ next: Interview | null }>('POST', `/sessions/${joined.session_id}/interview/${q.id}`, { action, text, t: 0 }, joined.token).catch(() => null);
    setText('');
    setQueue([...(r?.next ? [r.next] : []), ...queue.slice(1)]);
  }
  async function rate(ease: number) {
    await api('POST', `/sessions/${joined.session_id}/ease`, { ease }, joined.token).catch(() => {});
    onDone();
  }
  return (
    <div className="mx-auto w-full max-w-lg px-5 py-16">
      {q ? (
        <form key={q.id} onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send('answer'); }}>
          <p className="text-sm text-soft">{q.basis}</p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">{q.question}</h1>
          <textarea aria-label="Your answer" autoFocus rows={3} className="input mt-5" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="mt-3 flex gap-2"><Button type="submit" look="primary" disabled={!text.trim()}>Send answer</Button><Button look="quiet" onClick={() => send('dismiss')}>Skip</Button></div>
        </form>
      ) : (
        <div>
          <h1 className="text-xl font-semibold tracking-tight">How easy was that task?</h1>
          <div className="mt-6 grid grid-cols-7 gap-1.5" role="group" aria-label="Ease from 1, very difficult, to 7, very easy">{[1, 2, 3, 4, 5, 6, 7].map((n) => <Button key={n} size="lg" className="px-0!" onClick={() => rate(n)}>{n}</Button>)}</div>
          <div className="mt-2 flex justify-between text-sm text-soft"><span>Very difficult</span><span>Very easy</span></div>
        </div>
      )}
    </div>
  );
}
