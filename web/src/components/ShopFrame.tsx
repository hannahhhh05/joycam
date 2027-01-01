import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { BASE } from '../lib/api';

type Message = { jc: 1; type: string; [k: string]: unknown };
type Props = { patch?: Record<string, string>; start?: number; track?: boolean; page?: string; smoke?: boolean; title: string; className?: string; scale?: number; onMessage?: (m: Message) => void };

/**
 * Hosts the shop. `sandbox` without allow-same-origin gives the frame an opaque origin, so generated code
 * cannot reach this page, its storage or the participant's session.
 */
export default function ShopFrame({ patch = {}, start = 0, track = false, page, smoke = false, title, className = '', scale = 1, onMessage }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'loading' | 'on' | 'failed'>('loading');
  const receive = useEffectEvent((e: MessageEvent) => {
    if (e.source !== frame.current?.contentWindow || e.data?.jc !== 1) return;
    const m = e.data as Message;
    const send = (data: object) => frame.current?.contentWindow?.postMessage({ jc: 1, ...data }, '*');
    if (m.type === 'ready') send({ cmd: 'init', patch, start, track, page });
    if (m.type === 'started') { setState('on'); if (smoke) send({ cmd: 'smoke' }); }
    if (m.type === 'failed') { setState('failed'); if (smoke) send({ cmd: 'smoke' }); }
    onMessage?.(m);
  });
  useEffect(() => {
    addEventListener('message', receive);
    return () => removeEventListener('message', receive);
  }, []);
  return (
    <div className={`relative overflow-hidden bg-white ${className}`}>
      {state !== 'on' && <p className="absolute inset-0 grid place-items-center text-sm text-soft">{state === 'failed' ? 'This version could not be compiled.' : 'Opening the shop'}</p>}
      <iframe ref={frame} title={title} sandbox="allow-scripts allow-forms" src={`${BASE}shop.html`} className="relative block origin-top-left border-0" style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, transform: scale === 1 ? undefined : `scale(${scale})` }} />
    </div>
  );
}
