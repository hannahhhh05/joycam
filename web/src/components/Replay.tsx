import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Replayer } from 'rrweb';
import 'rrweb/dist/style.css';
import type { Detail } from '../lib/types';
import { Button, Empty, PAGES, clock } from './ui';

type Mark = { t: number; end: number; text: string; color: string; row: number };
const ROWS = ['Pages', 'Actions', 'Camera', 'Voice', 'Friction'];

export default function Replay({ d, at, onTime }: { d: Detail; at: number; onTime: (t: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<Replayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(at);
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null);
  const total = Math.max(d.session.duration_ms, 1000);
  const playable = d.replay.length > 2;
  // Replay timestamps are wall-clock; the first page view marks zero on the session clock.
  const offset = useMemo(() => {
    const firstPage = d.events.find((e) => e.type === 'page');
    return firstPage?.t ?? 0;
  }, [d]);

  useEffect(() => {
    if (!playable || !box.current) return;
    const r = new Replayer(d.replay as never, { root: box.current, mouseTail: { strokeStyle: '#2563c9', lineWidth: 2 }, skipInactive: false, showWarning: false });
    player.current = r;
    const fit = () => {
      const f = r.iframe;
      const scale = Math.min(box.current!.clientWidth / (f.offsetWidth || 1), 520 / (f.offsetHeight || 1), 1);
      r.wrapper.style.transform = `scale(${scale})`;
      r.wrapper.style.marginLeft = `${Math.max(0, (box.current!.clientWidth - f.offsetWidth * scale) / 2)}px`;
      box.current!.style.height = `${f.offsetHeight * scale}px`;
    };
    r.on('resize', fit);
    r.on('finish', () => setPlaying(false));
    r.pause(Math.max(0, at - offset));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current);
    return () => { ro.disconnect(); r.destroy(); player.current = null; };
  }, [d]);

  const seek = (t: number, play = playing) => {
    setTime(t);
    onTime(t);
    if (play) player.current?.play(Math.max(0, t - offset)); else player.current?.pause(Math.max(0, t - offset));
  };
  useEffect(() => { seek(at, false); setPlaying(false); }, [at]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => { const t = (player.current?.getCurrentTime() ?? 0) + offset; setTime(Math.min(t, total)); onTime(t); }, 200);
    return () => clearInterval(id);
  }, [playing]);

  const marks = useMemo(() => {
    const out: Mark[] = [];
    const views = d.events.filter((e) => e.type === 'page');
    views.forEach((v, i) => out.push({ t: v.t, end: views[i + 1]?.t ?? total, text: PAGES[v.page] ?? v.page, color: 'bg-line-strong', row: 0 }));
    for (const e of d.events) {
      if (e.type === 'click') out.push({ t: e.t, end: e.t, text: `Clicked ${e.data.label}${e.data.effect ? '' : ', no visible change'}`, color: 'bg-observed', row: 1 });
      if (e.type === 'validation') out.push({ t: e.t, end: e.t, text: `${e.data.field} rejected`, color: 'bg-observed', row: 1 });
      if (e.type === 'visual') out.push({ t: e.t, end: e.t, text: String(e.data.text), color: 'bg-faint', row: 2 });
      if (e.type === 'speech') out.push({ t: e.t, end: e.t, text: `“${e.data.text}”`, color: 'bg-reported', row: 3 });
    }
    d.interviews.filter((i) => i.answer && i.mode === 'live').forEach((i) => out.push({ t: i.t, end: i.t, text: `Answered: “${i.answer}”`, color: 'bg-reported', row: 3 }));
    d.frictions.forEach((f) => out.push({ t: f.t, end: f.t_end, text: f.observation, color: 'bg-bad', row: 4 }));
    return out;
  }, [d]);

  return (
    <div>
      {playable ? <div ref={box} className="overflow-hidden rounded-lg border border-line bg-wash" /> : <Empty title="No screen recording for this session">The interaction timeline below is complete. Recordings are kept for some sample sessions only, to keep the download small.</Empty>}
      <div className="mt-3 flex items-center gap-3">
        {playable && <Button size="sm" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing) player.current?.play(Math.max(0, (time >= total - 300 ? 0 : time) - offset)); else player.current?.pause(); setPlaying(!playing); }}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? 'Pause' : 'Play'}</Button>}
        <span className="font-mono text-sm tabular-nums">{clock(time)} / {clock(total)}</span>
      </div>
      <div className="mt-3 grid grid-cols-[4.5rem_1fr] text-xs text-soft">
        <div>{ROWS.map((r) => <p key={r} className="flex h-7 items-center">{r}</p>)}</div>
        <div className="relative cursor-pointer" role="slider" tabIndex={0} aria-label="Session time" aria-valuemin={0} aria-valuemax={Math.round(total / 1000)} aria-valuenow={Math.round(time / 1000)}
          onKeyDown={(e) => { if (e.key === 'ArrowRight') seek(Math.min(total, time + 2000)); if (e.key === 'ArrowLeft') seek(Math.max(0, time - 2000)); }}
          onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - b.left) / b.width) * total); }} onPointerLeave={() => setTip(null)}>
          {ROWS.map((r) => <i key={r} className="block h-7 border-t border-line" />)}
          {marks.map((m, i) => {
            const wide = m.end - m.t > total * 0.006;
            return <i key={i} onPointerEnter={() => setTip({ x: (m.t / total) * 100, text: `${clock(m.t)}  ${m.text}` })} className={`absolute ${m.color} ${m.row === 0 ? 'h-4 rounded-sm ring-1 ring-white' : wide ? 'h-2 rounded-full opacity-80' : 'size-2 -translate-x-1/2 rounded-full ring-1 ring-white'}`} style={{ left: `${(m.t / total) * 100}%`, width: wide || m.row === 0 ? `${((m.end - m.t) / total) * 100}%` : undefined, top: m.row * 28 + (m.row === 0 ? 6 : 10) }} />;
          })}
          <i className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: `${(Math.min(time, total) / total) * 100}%` }} />
          {tip && <span className="pointer-events-none absolute -top-8 z-10 max-w-72 truncate rounded-md bg-ink px-2.5 py-1.5 text-white" style={tip.x > 50 ? { right: `${100 - tip.x}%` } : { left: `${tip.x}%` }}>{tip.text}</span>}
        </div>
      </div>
    </div>
  );
}
