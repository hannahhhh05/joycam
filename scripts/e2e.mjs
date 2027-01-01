/** Walks the public demo end to end in a real browser. Usage: node scripts/e2e.mjs [url] [screenshot folder] */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { participate, rng, wrapUp } from './participant.mjs';

const { chromium } = createRequire(new URL('../web/package.json', import.meta.url))('playwright-core');
const url = (process.argv[2] ?? 'http://localhost:4317/').replace(/\/?$/, '/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
const problems = [];
page.on('pageerror', (e) => problems.push('page error: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) problems.push('console: ' + m.text().slice(0, 300)); });
const sampleId = JSON.parse(readFileSync(new URL('../web/public/sample-study.json', import.meta.url), 'utf8')).study.id;
const t0 = Date.now();
const step = async (name) => { console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s  ${name}`); if (shots) await page.screenshot({ path: `${shots}/${name.replace(/\W+/g, '-')}.png`, fullPage: false }); };
const must = (ok, text) => { if (!ok) throw new Error(text); };

try {
  await page.goto(url);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await step('01 landing');
  await page.getByRole('link', { name: 'Try JoyCam' }).click();
  await page.getByLabel(/Record how I use/).check();
  await step('02 consent');
  await page.getByRole('button', { name: 'Start the task' }).click();
  const random = rng(7);
  await participate(page, { random, steady: true, log: (...a) => console.log('      ', ...a) });
  await step('03 after task');
  await wrapUp(page, { random, ease: 3 });
  await page.getByRole('button', { name: 'Ask the agent why' }).waitFor({ timeout: 30000 });
  await step('04 report');
  const friction = Number((await page.locator('h1').textContent()).match(/\d+/)?.[0]);
  must(friction >= 3, `expected several friction events, saw ${friction}`);
  await page.getByRole('button', { name: 'Ask the agent why' }).click();
  await page.getByRole('button', { name: 'See the change it wrote' }).click({ timeout: 40000, trial: true });
  await step('05 hypotheses');
  await page.getByRole('button', { name: 'See the change it wrote' }).click();
  const approve = page.getByRole('button', { name: 'Approve for participants' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Approve for participants' && !b.disabled), null, { timeout: 40000 });
  await step('06 fix');
  await approve.click();
  await page.getByRole('button', { name: 'Use the shop with this change' }).click({ timeout: 15000 });
  await participate(page, { random, steady: true });
  await wrapUp(page, { random, ease: 6 });
  await page.getByRole('heading', { name: /Before and after/ }).waitFor({ timeout: 30000 });
  await step('07 compare');
  await page.getByRole('link', { name: 'See a finished experiment' }).click();
  await page.getByRole('link', { name: 'Your walkthrough' }).waitFor({ timeout: 40000 });
  await step('08 dashboard');
  await page.reload();
  await page.getByRole('link', { name: 'Your walkthrough' }).waitFor({ timeout: 40000 });
  console.log('       workspace survives a reload');
  const first = await (await browser.newContext()).newPage();
  first.on('request', (r) => { const h = new URL(r.url()); if (/^(127\.|localhost)/.test(h.hostname) && h.origin !== new URL(url).origin) problems.push('reached for ' + r.url()); });
  await first.goto(`${url}app/${sampleId}/sessions`);
  await first.locator('a[href*="/sessions/ses_"]').first().click({ timeout: 60000 });
  await first.getByRole('button', { name: 'Play' }).waitFor({ timeout: 15000 });
  await first.waitForTimeout(1500);
  console.log('       a shared study link opens on a first visit, and its replay loads');
  must(problems.length === 0, 'Browser reported problems');
  console.log('PASS');
} catch (e) {
  await page.screenshot({ path: `${shots ?? '.'}/failure.png` }).catch(() => {});
  console.log('FAIL', e.message, problems.slice(0, 8));
  process.exitCode = 1;
} finally {
  await browser.close();
}
