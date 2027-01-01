/** Entry point of the sandboxed iframe: hosts the shop, compiles editable components, records behaviour. */
import '@fontsource-variable/bricolage-grotesque';
import './shop.css';
import { Component, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { record } from 'rrweb';
import { ProductArt } from './catalog';
import { ProductCard, ShopProvider, money, useShop, viewKey, type ShopApi } from './kit';
import { compileAll } from './runtime';
import { smoke } from './smoke';
import { startTracker } from './tracker';

type Init = { jc: 1; cmd: 'init'; patch: Record<string, string>; start: number; track: boolean; page?: string };
const post = (type: string, payload: object = {}) => window.parent.postMessage({ jc: 1, type, ...payload }, '*');
const root = document.getElementById('root')!;
const errors: string[] = [];
const api: { current: ShopApi | null } = { current: null };

class Guard extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) {
    errors.push(`${this.props.name}: ${e.message}`);
    post('error', { message: `${this.props.name}: ${e.message}` });
  }
  render() { return this.state.failed ? <p className="form-error">This part of the page could not be shown.</p> : this.props.children; }
}

function Pages({ parts }: { parts: Record<string, ComponentType> }) {
  const shop = useShop();
  const part = (name: string) => { const C = parts[name]; return <Guard name={name}><C /></Guard>; };
  const body: Record<string, () => ReactNode> = {
    shop: () => (
      <div className="listing">
        {part('Filters')}
        {shop.results.length ? <div className="grid">{shop.results.map((p) => <ProductCard key={p.id} product={p} />)}</div> : <p className="empty">Nothing matches.</p>}
      </div>
    ),
    product: () => (
      <div className="product" key={shop.product.id}>
        <div className="product-art" data-jc="product-photo" data-jc-label="Product photo"><ProductArt product={shop.product} /></div>
        <div>{part('ProductInfo')}{part('AddToCart')}</div>
      </div>
    ),
    cart: () => (
      <div className="cart">
        <h1>Your Edit</h1>
        {shop.items.length === 0 ? <p className="empty">There is nothing here yet.</p> : (
          <>
            {shop.items.map(({ product, quantity }) => (
              <div className="cart-item" key={product.id} data-jc="cart-item" data-jc-label={'Cart item'}>
                <div className="thumb"><ProductArt product={product} /></div>
                <div className="grow"><strong>{product.name}</strong><span>{money(product.price)}</span></div>
                <div className="qty">
                  <button aria-label={'Remove one ' + product.name} data-jc="qty-minus" data-jc-label="Quantity minus" onClick={() => shop.setQuantity(product.id, quantity - 1)}>&minus;</button>
                  <span>{quantity}</span>
                  <button aria-label={'Add one ' + product.name} data-jc="qty-plus" data-jc-label="Quantity plus" onClick={() => shop.setQuantity(product.id, quantity + 1)}>+</button>
                </div>
              </div>
            ))}
            {part('CartSummary')}
          </>
        )}
      </div>
    ),
    account: () => part('AccountGate'),
    checkout: () => <div className="checkout">{part('CheckoutForm')}{part('OrderSummary')}</div>,
    done: () => <div className="done"><h1>Order placed</h1><p>This is a demonstration shop. Nothing was charged and nothing will be sent.</p></div>,
  };
  return (
    <>
      {part('Nav')}
      <main>
        {shop.canGoBack && <button className="back" data-jc="back" data-jc-label="Back link" data-jc-role="back" onClick={shop.back}>&larr; Back</button>}
        {body[shop.page]()}
      </main>
    </>
  );
}

let started = false;
addEventListener('message', async (e: MessageEvent) => {
  if (e.source !== window.parent || e.data?.jc !== 1) return;
  if (e.data.cmd === 'init' && !started) {
    started = true;
    const init = e.data as Init;
    let parts;
    try {
      parts = compileAll(init.patch ?? {});
    } catch (err) {
      errors.push((err as Error).message);
      return post('failed', { message: (err as Error).message });
    }
    const clock = () => Date.now() - init.start;
    const tracker = init.track ? startTracker(root, clock, (event) => post('event', { event })) : null;
    createRoot(root, { onUncaughtError: (err) => errors.push(String(err)) }).render(
      <ShopProvider api={api} emit={(type, data, component) => tracker?.emit(type, data as never, component)} onView={(v) => {
        scrollTo(0, 0);
        tracker?.view(v.page, viewKey(v));
        post('view', { page: v.page });
      }}>
        <Pages parts={parts} />
      </ShopProvider>,
    );
    setTimeout(() => {
      tracker?.view('shop', 'shop');
      if (init.track) record({ emit: (event) => post('replay', { event }), maskAllInputs: true, sampling: { mousemove: 60, scroll: 200, input: 'last' }, slimDOMOptions: 'all', recordCanvas: false });
      if (init.page && init.page !== 'shop') {
        api.current?.addToCart('harbour');
        setTimeout(() => (init.page === 'product' ? api.current?.open('harbour') : api.current?.go(init.page as never)), 30);
      }
      post('started');
    }, 50);
  }
  if (e.data.cmd === 'smoke') {
    if (!api.current) await new Promise((r) => setTimeout(r, 300));
    post('checks', { checks: api.current ? await smoke(root, api, errors) : [{ name: 'Compiles', passed: false, detail: errors[0] ?? 'Did not start' }] });
  }
});
post('ready');
