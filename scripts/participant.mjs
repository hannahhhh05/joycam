/**
 * A scripted participant that operates the real shop with mouse and keyboard.
 * It is a set of hand-written habits, not a model of people. Used for end-to-end tests and for the labelled sample study.
 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ANSWERS = [
  [/add button/i, ['I was not sure it had been added to the cart', 'Nothing happened so I pressed it again', 'I wanted to see if it worked']],
  [/menu|links|find there/i, ['I was looking for lamps but the menu names mean nothing to me', 'Looking for the lighting section']],
  [/scroll|went back|product page|cart/i, ['I wanted to check whether delivery was included', 'I was looking for the checkout button', 'I could not see how to go to the next step']],
  [/account/i, ['I did not want to create an account for one lamp']],
  [/field|phone/i, ['The error did not say what was wrong with the phone number']],
  [/expect it to be/i, ['Right under the total, like other shops']],
  [/expect to see about cost/i, ['The full price with delivery in the cart']],
  [/called it/i, ['Lighting, or just lamps']],
  [/whether it had worked/i, ['I opened the cart to check']],
];

export async function participate(page, { random, steady = false, log = () => {} }) {
  const chance = (p) => random() < p;
  const between = (a, b) => a + random() * (b - a);
  const wait = (a, b = a) => page.waitForTimeout(between(a, b));
  const element = await page.waitForSelector('iframe[title^="Oda"]', { timeout: 60000 });
  const shop = await element.contentFrame();
  await shop.waitForSelector('[data-jc="brand"]', { timeout: 30000 });
  let over = false;
  const habits = { patience: between(9000, 24000), costly: chance(0.35), averse: chance(0.28), fussy: between(1, 4) };

  const at = (jc) => shop.locator(`[data-jc="${jc}"]`).first();
  const where = () => shop.evaluate(() => (document.querySelector('.cart') ? 'cart' : document.querySelector('.gate') ? 'account' : document.querySelector('.checkout') ? 'checkout' : document.querySelector('.product') ? 'product' : document.querySelector('.done') ? 'done' : 'shop'));
  async function click(target) {
    const loc = typeof target === 'string' ? at(target) : target;
    await loc.scrollIntoViewIfNeeded({ timeout: 4000 });
    const b = await loc.boundingBox();
    await page.mouse.move(b.x + b.width * between(0.3, 0.7), b.y + b.height * between(0.35, 0.65), { steps: 12 });
    await wait(120, 350);
    await page.mouse.down();
    await page.mouse.up();
    await wait(550, 700);
  }
  async function interview() {
    const box = page.locator('aside textarea');
    if (!(await box.count())) return;
    const q = await page.locator('aside section[aria-live] p').first().textContent().catch(() => '');
    if (!steady && chance(0.25)) return page.getByRole('button', { name: 'Skip' }).click().catch(() => {});
    const options = ANSWERS.find(([rx]) => rx.test(q))?.[1] ?? ['I was just looking around'];
    await wait(900, 1800);
    await box.fill(options[Math.floor(random() * options.length)], { timeout: 3000 }).catch(() => {});
    await page.locator('aside').getByRole('button', { name: 'Send' }).click({ timeout: 3000 }).catch(() => {});
    log('answered:', q);
    await wait(500, 900);
  }
  async function giveUp(why) { log('gave up:', why); over = true; await page.getByRole('button', { name: 'Give up' }).click(); }
  const wheel = async (dy) => { const b = await element.boundingBox(); await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6); await page.mouse.wheel(0, dy); };

  // 1. Find a lamp
  await wait(1500, 3000);
  const menu = await shop.locator('.nav-links button').allTextContents();
  const obvious = menu.findIndex((t) => /light|lamp/i.test(t));
  const ids = ['nav-kitchen', 'nav-lighting', 'nav-bedroom'];
  if (obvious >= 0) await click(ids[obvious]);
  else if (steady || chance(0.5)) for (const id of chance(0.5) ? ['nav-kitchen', 'nav-lighting'] : ['nav-bedroom', 'nav-kitchen', 'nav-lighting']) { await click(id); await wait(1600, 3200); }
  else { await wheel(300); await wait(900, 1600); await wheel(-300); await wait(600, 900); }
  const clear = (await at('filter-mid').textContent()).includes('$');
  if (chance(0.35)) {
    if (clear) await click('filter-mid');
    else { await click('filter-low'); await wait(1200, 2200); await click('filter-low'); }
    await wait(600, 1200);
  }
  await interview();
  const choice = (await at('card-moon').count()) && chance(0.35) && !steady ? 'card-moon' : 'card-harbour';
  await click(choice);

  // 2. Add it, and try again if nothing seems to happen
  await wait(1800, 3600);
  await click('add-button');
  const confirmed = () => shop.evaluate(() => /in your cart|\(\d+\)/.test(document.body.innerText));
  let presses = 1;
  if (!(await confirmed())) while (presses < 3 && (presses === 1 ? steady || chance(0.6) : chance(0.3))) { await wait(1300, 2600); await click('add-button'); presses++; }
  await wait(2200, 2800);
  await interview();
  await interview();
  await click('nav-cart');
  await wait(1200, 2200);
  for (let i = 1; i < presses; i++) await click('qty-minus');

  // 3. Look for the way to checkout
  if (habits.costly && !steady && !(await at('cart-total').count()) && chance(0.5)) { await wait(7200, 8200); await click('back'); await wait(1500, 2500); await click('nav-cart'); }
  const began = Date.now();
  let direction = 1;
  while (!over && (await where()) === 'cart') {
    const view = await shop.evaluate(() => {
      const b = document.querySelector('[data-jc="checkout-button"]');
      const r = b.getBoundingClientRect();
      return { visible: r.top >= 0 && r.bottom <= innerHeight, strong: b.className.includes('btn-primary'), end: scrollY + innerHeight >= document.documentElement.scrollHeight - 5, top: scrollY < 5 };
    });
    if (view.visible && (view.strong || chance(0.4) || (steady && Date.now() - began > 10000))) { await wait(700, 1800); await click('checkout-button'); break; }
    if (!steady && Date.now() - began > habits.patience) { await giveUp('no way to checkout'); break; }
    if (view.end) direction = -1;
    if (view.top) direction = 1;
    await wheel(direction * between(350, 600));
    await wait(1100, 2100);
    await interview();
  }

  // 4. Account step
  if (!over && (await where()) === 'account') {
    await wait(1500, 3000);
    if (await at('guest-checkout').count()) await click('guest-checkout');
    else if (habits.averse && !steady) await giveUp('has to create an account');
    else {
      await shop.locator('input[name="account-email"]').pressSequentially('sam@example.com', { delay: 25 });
      await shop.locator('input[name="account-password"]').pressSequentially('lamp-lamp', { delay: 25 });
      await click('account-continue');
    }
  }
  // 5. Delivery details
  if (!over && (await where()) === 'checkout') {
    await wait(1200, 2400);
    const total = Number((await shop.locator('.row-total strong').textContent()).replace('$', ''));
    if (total > 80 && !steady && chance(0.6)) { await giveUp(`total is ${total}`); return { over }; }
    for (const [name, value] of [['name', 'Sam Rivera'], ['address', '12 Hill Street'], ['postcode', '179102'], ['phone', '91234567']]) await shop.locator(`input[name="${name}"]`).pressSequentially(value, { delay: 20 });
    const tries = ['9123 4567', '6591234567', '+65 91234567'];
    await click('place-order');
    for (let i = 0; i < tries.length && (await where()) === 'checkout'; i++) {
      if (!steady && i >= habits.fussy) { await giveUp('form keeps rejecting'); return { over }; }
      const hinted = /\+65/.test(await shop.locator('.checkout-form').innerText());
      await wait(1300, 2600);
      await shop.locator('input[name="phone"]').fill(hinted ? '+65 91234567' : tries[i]);
      await click('place-order');
    }
  }
  return { over };
}

/** Closing questions and the ease rating. */
export async function wrapUp(page, { random, ease }) {
  const first = page.getByRole('button', { name: '1', exact: true });
  for (let i = 0; i < 5; i++) {
    await Promise.race([first.waitFor({ timeout: 40000 }), page.locator('main textarea, form textarea').first().waitFor({ timeout: 40000 })]);
    if (await first.count()) break;
    const q = await page.locator('h1').last().textContent();
    const options = ANSWERS.find(([rx]) => rx.test(q))?.[1] ?? ['Nothing really'];
    await page.locator('textarea').fill(options[Math.floor(random() * options.length)]);
    await page.getByRole('button', { name: 'Send answer' }).click();
    await page.waitForTimeout(500);
  }
  await page.getByRole('button', { name: String(ease), exact: true }).click();
}
