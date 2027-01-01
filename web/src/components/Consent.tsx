import { useState, type ReactNode } from 'react';
import type { Permissions } from './LiveSession';
import { Button } from './ui';

function Option({ title, children, ...p }: { title: string; children: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer gap-3 border-t border-line py-4">
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} className="mt-1 size-4 shrink-0 accent-ink" />
      <span><span className="font-medium">{title}</span><span className="mt-0.5 block text-sm text-soft">{children}</span></span>
    </label>
  );
}

export default function Consent({ where, retention, onStart, children, busy }: { where: string; retention?: number; onStart: (p: Permissions) => void; children?: ReactNode; busy?: boolean }) {
  const [agreed, setAgreed] = useState(false);
  const [p, setP] = useState<Permissions>({ camera: false, microphone: false });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (agreed) onStart(p); }}>
      <Option title="Record how I use the shop" checked={agreed} onChange={setAgreed}>Required. Clicks, scrolling, pointer movement and the pages you open. Typed text is masked before it is saved. {where}{retention ? ` Sessions are deleted after ${retention} days, and you can delete yours at the end.` : ''}</Option>
      <Option title="Use my camera" checked={p.camera} onChange={(camera) => setP({ ...p, camera })}>Optional. Notes head turns and distance only, worked out on your device. Video is never saved or sent, and it cannot tell how you feel.</Option>
      <Option title="Transcribe my voice" checked={p.microphone} onChange={(microphone) => setP({ ...p, microphone })}>Optional, for thinking aloud. Only the text is kept. Your browser does the transcription, and Chrome and Edge send the audio to Google or Microsoft to do it.</Option>
      <div className="mt-4 flex flex-wrap items-center gap-3"><Button type="submit" look="primary" size="lg" disabled={!agreed || busy}>Start the task</Button>{children}</div>
    </form>
  );
}
