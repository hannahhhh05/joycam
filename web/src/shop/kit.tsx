/** Everything the editable components may import as '@shop/kit'. This file itself is not editable by the agent. */
import { createContext, useContext, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { PRODUCTS, ProductArt, type Product } from './catalog';

export const DELIVERY = 14.5;
export const HANDLING = 3;
export type Page = 'shop' | 'product' | 'cart' | 'account' | 'checkout' | 'done';
type Form = { name?: string; address?: string; postcode?: string; phone?: string };
type View = { page: Page; category: string | null; productId: string | null };
export type Emit = (type: string, data?: Record<string, unknown>, component?: string) => void;

export const money = (n: number) => '$' + (Number.isInteger(n) ? n.toFixed(0) : n.toFixed(2));
export const viewKey = (v: View) => v.page + (v.page === 'shop' && v.category ? ':' + v.category : v.page === 'product' ? ':' + v.productId : '');

function useShopState(emit: Emit, onView: (v: View) => void) {
  const [view, setView] = useState<View>({ page: 'shop', category: null, productId: null });
  const [history, setHistory] = useState<View[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [filters, setFilters] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const show = (next: View, remember = true) => {
    if (viewKey(next) === viewKey(view)) return;
    if (remember) setHistory([...history, view]);
    setView(next);
    onView(next);
  };
  const product = PRODUCTS.find((p) => p.id === view.productId) ?? PRODUCTS[0];
  const results = PRODUCTS.filter((p) => {
    const bands = filters.filter((f) => f !== 'stock');
    const inBand = bands.length === 0 || bands.some((b) => (b === 'low' ? p.price < 50 : b === 'mid' ? p.price >= 50 && p.price <= 90 : p.price > 90));
    return (!view.category || p.category === view.category) && inBand && (!filters.includes('stock') || p.stock)
      && (!query || (p.name + ' ' + p.category).toLowerCase().includes(query.toLowerCase()));
  });
  const items = Object.entries(cart).map(([id, quantity]) => ({ product: PRODUCTS.find((p) => p.id === id)!, quantity }));
  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const charges = subtotal ? { delivery: DELIVERY, handling: HANDLING } : { delivery: 0, handling: 0 };

  return {
    page: view.page, category: view.category, product, results, filters, query, items,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
    totals: { subtotal, ...charges, total: subtotal + charges.delivery + charges.handling },
    canGoBack: history.length > 0 && view.page !== 'done',
    quantityOf: (id: string) => cart[id] ?? 0,
    go: (page: Page) => {
      if (['shop', 'cart', 'account', 'checkout'].includes(page)) show({ ...view, page });
    },
    back: () => {
      const last = history[history.length - 1];
      if (last) {
        setHistory(history.slice(0, -1));
        show(last, false);
      }
    },
    browse: (category: string | null) => {
      setQuery('');
      show({ page: 'shop', category, productId: null });
    },
    open: (id: string) => show({ ...view, page: 'product', productId: id }),
    search: (text: string) => {
      setQuery(text);
      emit('action', { name: 'search', results: PRODUCTS.filter((p) => p.name.toLowerCase().includes(text.toLowerCase())).length }, 'search');
      show({ page: 'shop', category: null, productId: null });
    },
    toggleFilter: (id: string) => {
      const on = !filters.includes(id);
      setFilters(on ? [...filters, id] : filters.filter((f) => f !== id));
      emit('action', { name: on ? 'filter_on' : 'filter_off', key: id }, 'filter-' + id);
    },
    addToCart: (id: string) => {
      setCart({ ...cart, [id]: (cart[id] ?? 0) + 1 });
      emit('action', { name: 'add_to_cart', key: id }, 'add-button');
    },
    setQuantity: (id: string, quantity: number) => {
      const next = { ...cart };
      if (quantity <= 0) delete next[id];
      else next[id] = quantity;
      setCart(next);
      if (quantity < (cart[id] ?? 0)) emit('action', { name: 'remove_item', key: id }, 'cart-item');
    },
    createAccount: ({ email, password }: { email: string; password: string }) => {
      if (!/^\S+@\S+$/.test(email)) return emit('validation', { field: 'account email' }, 'account-gate');
      if (password.length < 8) return emit('validation', { field: 'account password' }, 'account-gate');
      show({ ...view, page: 'checkout' });
    },
    placeOrder: (form: Form): Record<string, string> => {
      const errors: Record<string, string> = {};
      if (!form.name?.trim()) errors.name = 'Enter the name for the delivery.';
      if (!form.address?.trim()) errors.address = 'Enter a street address.';
      if (!/^\d{6}$/.test(form.postcode?.trim() ?? '')) errors.postcode = 'Enter a 6 digit postcode, like 018956.';
      if (!/^\+\d{1,3} [\d ]{6,}$/.test(form.phone?.trim() ?? '')) errors.phone = 'Start with the country code and a space, like +65 91234567.';
      for (const field of Object.keys(errors)) emit('validation', { field }, 'checkout-form');
      if (Object.keys(errors).length === 0) show({ page: 'done', category: null, productId: null }, false);
      return errors;
    },
  };
}

type Shop = ReturnType<typeof useShopState>;
const ShopContext = createContext<Shop | null>(null);
export const useShop = () => useContext(ShopContext)!;

export function ShopProvider({ emit, onView, api, children }: { emit: Emit; onView: (v: View) => void; api: { current: Shop | null }; children: ReactNode }) {
  const state = useShopState(emit, onView);
  api.current = state;
  return <ShopContext value={state}>{children}</ShopContext>;
}
export type ShopApi = Shop;

export function Field({ name, label, value, onChange, type = 'text', error, hint }: { name: string; label: string; value: string; onChange: (v: string) => void; type?: string; error?: string; hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} type={type} value={value} autoComplete="off" aria-invalid={!!error} aria-describedby={error || hint ? id + '-d' : undefined} onChange={(e) => onChange(e.target.value)} />
      {(error || hint) && <p id={id + '-d'} className={error ? 'field-error' : 'field-hint'}>{error || hint}</p>}
    </div>
  );
}

export function SearchBox() {
  const { search } = useShop();
  const [text, setText] = useState('');
  return (
    <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); search(text.trim()); }}>
      <input data-jc="search" data-jc-label="Search box" aria-label="Search" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} />
    </form>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { open } = useShop();
  return (
    <button className="card" data-jc={'card-' + product.id} data-jc-label={product.name} data-jc-role="card" onClick={() => open(product.id)}>
      <ProductArt product={product} />
      <span className="card-name">{product.name}</span>
      <span className="card-price">{money(product.price)}</span>
    </button>
  );
}

export function Recommendations() {
  const { items } = useShop();
  const inCart = useRef(items.map((i) => i.product.id));
  const picks = useMemo(() => PRODUCTS.filter((p) => !inCart.current.includes(p.id) && p.stock).slice(0, 3), []);
  return (
    <div className="recs" data-jc="recommendations" data-jc-label="Recommendations">
      <h3>Lives well with</h3>
      <div className="recs-grid">{picks.map((p) => <ProductCard key={p.id} product={p} />)}</div>
    </div>
  );
}
