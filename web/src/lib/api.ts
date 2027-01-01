/** One client for both runtimes: the in-browser engine (public site) or a JoyCam server (VITE_RUNTIME=server). */
import { useSyncExternalStore } from 'react';

export const IN_BROWSER = import.meta.env.VITE_RUNTIME !== 'server';
export const BASE = import.meta.env.BASE_URL;
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type EngineState = { status: 'off' | 'starting' | 'ready' | 'failed'; text: string };
let engine: EngineState = { status: 'off', text: '' };
const watchers = new Set<() => void>();
const setEngine = (next: EngineState) => { engine = next; watchers.forEach((w) => w()); };
export const useEngine = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => engine);

type Pending = { ok: (v: string) => void; fail: (e: Error) => void };
const pending = new Map<number, Pending>();
let port: { postMessage(m: unknown): void } | null = null;
let ready: Promise<void> | null = null;
let counter = 0;

export function startEngine(): Promise<void> {
  if (!IN_BROWSER) {
    if (engine.status !== 'ready') setEngine({ status: 'ready', text: '' });
    return Promise.resolve();
  }
  ready ??= new Promise<void>((ok, fail) => {
    setEngine({ status: 'starting', text: 'Starting' });
    const base = new URL(BASE, location.href).href;
    const onmessage = ({ data }: MessageEvent) => {
      if (data.ready) { setEngine({ status: 'ready', text: '' }); ok(); }
      else if (data.failed) { ready = null; setEngine({ status: 'failed', text: data.failed }); fail(new Error(data.failed)); }
      else if (data.stage && engine.status === 'starting') setEngine({ status: 'starting', text: data.stage });
      else if (data.id) {
        const p = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) p?.fail(new ApiError(500, data.error));
        else p?.ok(data.response);
      }
    };
    const broken = () => { ready = null; setEngine({ status: 'failed', text: 'The engine could not start in this browser.' }); fail(new Error('Worker failed')); };
    if (!port) {
      // A shared worker lets the dashboard and a participant tab use the same database.
      if ('SharedWorker' in window) {
        const w = new SharedWorker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'joycam' });
        w.onerror = broken;
        w.port.onmessage = onmessage;
        port = w.port;
      } else {
        const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        w.onerror = broken;
        w.onmessage = onmessage;
        port = w;
      }
    }
    port.postMessage({ base });
  });
  return ready;
}

let researcherKey = '';
export const setResearcherKey = (k: string) => { researcherKey = k; };

export async function api<T = unknown>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers['X-Session-Token'] = token;
  if (researcherKey) headers.Authorization = `Bearer ${researcherKey}`;
  const payload = body === undefined ? null : JSON.stringify(body);
  let status: number;
  let text: string;
  if (IN_BROWSER) {
    await startEngine();
    const id = ++counter;
    const raw = await new Promise<string>((ok, fail) => {
      pending.set(id, { ok, fail });
      port!.postMessage({ id, method, path: '/api' + path, headers: JSON.stringify(headers), body: payload });
    });
    ({ status, body: text } = JSON.parse(raw));
  } else {
    if (payload) headers['Content-Type'] = 'application/json';
    const r = await fetch('/api' + path, { method, headers, body: payload });
    status = r.status;
    text = await r.text();
  }
  const data = text ? JSON.parse(text) : null;
  if (status >= 400) throw new ApiError(status, typeof data?.detail === 'string' ? data.detail : `Request failed (${status})`);
  return data as T;
}

/** The sample study is a static file; it is loaded into the workspace the first time someone opens it. */
let sample: Promise<void> | null = null;
export const ensureSample = () => (sample ??= (async () => {
  const studies = await api<{ kind: string }[]>('GET', '/studies');
  if (studies.some((s) => s.kind === 'sample')) return;
  const r = await fetch(BASE + 'sample-study.json');
  // Recordings name the site they were made on; point their fonts at this one.
  if (r.ok) await api('POST', '/studies/import?kind=sample', JSON.parse((await r.text()).replaceAll('%SITE%/', new URL(BASE, location.href).href)));
})().catch((e) => { sample = null; throw e; }));
