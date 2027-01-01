/** Exercises a build of the shop end to end. This proves the change works, not that it is easier to use. */
import { flushSync } from 'react-dom';
import type { ShopApi } from './kit';

export type Check = { name: string; passed: boolean; detail: string };
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

export async function smoke(root: HTMLElement, api: { current: ShopApi | null }, errors: string[]): Promise<Check[]> {
  const checks: Check[] = [];
  const shop = () => api.current!;
  const find = (id: string) => root.querySelector<HTMLElement>(`[data-jc="${id}"]`);
  const click = async (id: string) => {
    const el = find(id);
    if (!el) throw new Error(`${id} is missing`);
    flushSync(() => el.click());
    await wait();
  };
  const type = async (name: string, value: string) => {
    const input = root.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (!input) throw new Error(`${name} field is missing`);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(15);
  };
  const step = async (name: string, run: () => Promise<void>) => {
    const before = errors.length;
    try {
      await run();
      if (errors.length > before) throw new Error(errors[errors.length - 1]);
      const unnamed = [...root.querySelectorAll('button')].find((b) => !b.textContent?.trim() && !b.getAttribute('aria-label'));
      if (unnamed) throw new Error('A button has no readable name');
      checks.push({ name, passed: true, detail: '' });
    } catch (e) {
      checks.push({ name, passed: false, detail: String((e as Error).message).slice(0, 300) });
    }
  };
  const must = (ok: boolean, message: string) => { if (!ok) throw new Error(message); };

  await step('Product list renders and menu works', async () => {
    must(!!find('nav-lighting') && !!find('nav-cart'), 'A menu link is missing');
    await click('nav-lighting');
    must(shop().category === 'lighting', 'The menu link did not open its category');
  });
  await step('Filters change the results', async () => {
    const before = shop().results.length;
    await click('filter-mid');
    must(shop().results.length < before, 'The filter had no effect');
    await click('filter-mid');
  });
  await step('A product can be added to the cart', async () => {
    shop().open('harbour');
    await wait();
    await click('add-button');
    must(shop().itemCount === 1, `Cart holds ${shop().itemCount} items instead of 1`);
  });
  await step('Checkout can be reached from the cart', async () => {
    await click('nav-cart');
    must(shop().page === 'cart', 'The cart did not open');
    await click('checkout-button');
    must(['account', 'checkout'].includes(shop().page), 'The checkout control did not move forward');
  });
  await step('The account step can be passed', async () => {
    if (shop().page === 'checkout') return;
    if (find('guest-checkout')) await click('guest-checkout');
    else {
      await type('account-email', 'test@example.com');
      await type('account-password', 'sandbox-only');
      await click('account-continue');
    }
    must(shop().page === 'checkout', 'Could not get past the account step');
  });
  await step('An order can be placed', async () => {
    await type('name', 'Test Person');
    await type('address', '1 Test Street');
    await type('postcode', '018956');
    await type('phone', '+65 91234567');
    await click('place-order');
    must(shop().page === 'done', 'A valid order was not accepted');
  });
  return checks;
}
