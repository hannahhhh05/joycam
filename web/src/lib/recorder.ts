/** Buffers events from the shop, camera and microphone on one clock and delivers them in order. */
import { api, IN_BROWSER } from './api';
import type { Friction, Interview, Joined, TrackEvent } from './types';

type Reply = { frictions: Friction[]; question: Interview | null };

export class Recorder {
  readonly start = Date.now();
  private events: TrackEvent[] = [];
  private replay: unknown[] = [];
  private sending: Promise<void> = Promise.resolve();
  private timer = setInterval(() => void this.flush(), 2000);
  private socket: WebSocket | null = null;
  private waiting = new Map<number, { ok: (r: Reply) => void; fail: (e: Error) => void }>();
  private n = 0;
  error = '';

  constructor(private joined: Promise<Joined>, private onReply: (r: Reply) => void) {
    if (!IN_BROWSER) joined.then((j) => this.open(j)).catch(() => {});
    joined.catch((e) => { this.error = String(e.message); });
  }
  clock = () => Date.now() - this.start;
  add(e: TrackEvent) { this.events.push(e); }
  addReplay(e: unknown) { this.replay.push(e); }

  private open(j: Joined) {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/sessions/${j.session_id}`);
    ws.onopen = () => ws.send(JSON.stringify({ token: j.token }));
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.ready) { this.socket = ws; return; }
      const w = this.waiting.get(d.id);
      this.waiting.delete(d.id);
      if (d.error) w?.fail(new Error('Rejected')); else w?.ok(d.result);
    };
    ws.onclose = () => { this.socket = null; this.waiting.forEach((w) => w.fail(new Error('Disconnected'))); this.waiting.clear(); };
  }

  flush(): Promise<void> {
    this.sending = this.sending.then(async () => {
      if (!this.events.length && !this.replay.length) return;
      const j = await this.joined;
      const events = this.events.splice(0, 400);
      const replay = this.replay.splice(0, 3000);
      const batch = { events, replay, now: this.clock() };
      try {
        // Over HTTP when there is no open socket (always in the browser runtime).
        const reply = this.socket
          ? await new Promise<Reply>((ok, fail) => { const id = ++this.n; this.waiting.set(id, { ok, fail }); this.socket!.send(JSON.stringify({ id, batch })); })
          : await api<Reply>('POST', `/sessions/${j.session_id}/events`, batch, j.token);
        this.error = '';
        this.onReply(reply);
      } catch (e) {
        this.events.unshift(...events);
        this.replay.unshift(...(replay as never[]));
        this.error = (e as Error).message;
      }
    }).catch(() => {});
    return this.sending;
  }
  async finish() {
    clearInterval(this.timer);
    await new Promise((r) => setTimeout(r, 450)); // let the last click settle
    for (let i = 0; i < 20 && (this.events.length || this.replay.length); i++) await this.flush();
    this.socket?.close();
  }
  cancel() { clearInterval(this.timer); this.socket?.close(); }
}
