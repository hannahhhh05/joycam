/**
 * Records the sample study with scripted participants against a real JoyCam server, then exports it.
 * The size of the experiment is fixed up front and the script runs once: whatever result comes out is published.
 *
 *   cd web && VITE_RUNTIME=server npx vite build --outDir dist-server
 *   JOYCAM_WEB_DIST=../web/dist-server DATABASE_URL=sqlite:///./sample.db JOYCAM_RATE_LIMIT=1000000 uvicorn joycam.main:app --port 8123
 *   node scripts/make-sample.mjs http://127.0.0.1:8123
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { participate, rng, wrapUp } from './participant.mjs';

const { chromium } = createRequire(new URL('../web/package.json', import.meta.url))('playwright-core');
const base = process.argv[2] ?? 'http://127.0.0.1:8123';
const BASELINE = 8, PER_ARM = Number(process.env.PER_ARM ?? 30), AT_ONCE = 10;
const api = async (method, path, body) => {
  const r = await fetch(base + '/api' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
let failures = 0;

async function one(study, n) {
  const random = rng(1000 + n * 7919);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  try {
    await page.goto(`${base}/s/${study}?participant=synthetic-${String(n).padStart(3, '0')}&source=synthetic`);
    await page.getByLabel(/Record how I use/).check();
    await page.getByRole('button', { name: 'Start the task' }).click();
    const { over } = await participate(page, { random });
    await wrapUp(page, { random, ease: over ? 1 + Math.floor(random() * 3) : 4 + Math.floor(random() * 3) });
    await page.getByText('Thank you').waitFor();
  } catch (e) { failures++; console.log(`participant ${n} failed: ${e.message.split('\n')[0]}`); }
  await context.close();
}
async function many(study, from, count) {
  const queue = Array.from({ length: count }, (_, i) => from + i);
  let finished = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, count) }, async (_, k) => {
    await new Promise((r) => setTimeout(r, k * 400));
    while (queue.length) { await one(study, queue.shift()); if (++finished % 10 === 0) console.log(`  ${finished} of ${count}`); }
  }));
}
async function run(study) {
  let { id } = await api('POST', `/studies/${study}/runs`), r;
  do r = (await api('POST', `/runs/${id}/advance`)).run; while (r.status === 'running');
  console.log(`agent: ${r.state}, ${r.status} ${r.waiting_for ?? ''}. ${r.message}`);
  return r;
}

const study = (await api('POST', '/studies', {
  name: 'Desk lamp checkout', objective: 'Find what stops first-time visitors from finishing an order.',
  task: { title: 'Buy a desk lamp', instructions: 'You have $80 to spend, including delivery. Find a lamp you like and order it. This shop is not real, so use the details below.' },
  metrics: ['completion', 'time_s', 'ease'], settings: { min_sessions: 3, target_per_arm: PER_ARM, cooldown_s: 20, max_questions: 2 },
})).id;
console.log('baseline'); await many(study, 1, BASELINE);
await run(study);
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
await page.goto(`${base}/app/${study}/studio`);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Approve for participants' && !b.disabled), null, { timeout: 30000 });
await page.getByRole('button', { name: 'Approve for participants' }).click();
await page.getByText('Approved', { exact: false }).first().waitFor();
await page.close();
await run(study);
console.log('experiment'); await many(study, 101, PER_ARM * 2);
for (let extra = 0; extra < 10; extra++) { // replace sessions that crashed, never ones that finished
  const e = (await api('GET', `/studies/${study}/workspace`)).experiments[0];
  if (e.result.ready) break;
  await many(study, 400 + extra, 1);
}
await run(study);
await browser.close();

const data = await api('GET', `/studies/${study}/export`);
const ws = await api('GET', `/studies/${study}/workspace`);
const keep = new Set(data.sessions.filter((s) => !s.experiment_id).map((s) => s.id));
data.replay_chunks = data.replay_chunks.filter((c) => keep.has(c.session_id));
const out = (name, d) => writeFileSync(new URL(`../web/public/${name}`, import.meta.url), JSON.stringify(d).replaceAll(base.replace(/\/?$/, '/'), '%SITE%/'));
out('sample-study.json', data);

// A few real excerpts for the landing page.
const exp = ws.experiments[0], variant = ws.variants.find((v) => v.id === exp.arms[1].variant_id);
const hyp = ws.hypotheses.find((h) => h.id === variant.hypothesis_id), finding = ws.findings.find((f) => f.id === hyp.finding_id);
const main = exp.result.comparisons.find((c) => c.primary), pick = (type, n) => finding.evidence.filter((e) => e.type === type && e.tag !== 'completed').slice(0, n);
const baseline = ws.sessions.filter((s) => keep.has(s.id));
const star = (await Promise.all(baseline.map((s) => api('GET', `/sessions/${s.id}/detail`)))).sort((a, b) => b.interviews.filter((i) => i.answer).length + b.frictions.length - a.interviews.filter((i) => i.answer).length - a.frictions.length)[0];
const items = [
  ...star.events.filter((e) => e.type === 'page').map((e) => ({ t: e.t, kind: 'observed', text: `Opened ${({ shop: 'the product list', product: 'a product', cart: 'the cart', account: 'the account step', checkout: 'checkout', done: 'the confirmation' })[e.page]}` })),
  ...star.frictions.map((f) => ({ t: f.t_end, kind: 'friction', text: f.observation })),
  ...star.interviews.filter((i) => i.answer && i.mode === 'live').map((i) => ({ t: i.t + 1, kind: 'reported', text: `\u201c${i.answer}\u201d` })),
].sort((a, b) => a.t - b.t).filter((x, i, all) => x.text !== all[i - 1]?.text);
const friction = items.filter((i) => i.kind !== 'observed'), plain = items.filter((i) => i.kind === 'observed');
out('highlights.json', {
  study: ws.study.name, sessions: baseline.length, abandoned: baseline.filter((s) => s.status === 'abandoned').length, finding: finding.title,
  evidence: [...pick('observed', 3), ...pick('reported', 2)],
  hypotheses: ws.hypotheses.filter((h) => h.finding_id === finding.id).map((h) => ({ code: h.code, statement: h.statement, confidence: h.history.find((x) => x.from !== undefined)?.from ?? h.confidence, band: h.band })),
  variant: { title: variant.title, explanation: variant.explanation, file: variant.file, after: variant.after, diff: variant.diff },
  result: { text: exp.result.decision.text, control: exp.result.summaries.control.completion.value, variant: exp.result.summaries.variant_a.completion.value, n: exp.target_per_arm, ci: main.ci },
  trace: { total: star.session.duration_ms, items: [...friction.slice(0, 7), ...plain.slice(0, Math.max(2, 10 - friction.length))].sort((a, b) => a.t - b.t) },
});
console.log(`done. ${failures} failed sessions. ${exp.result.decision.text}`, JSON.stringify(exp.result.counts));
