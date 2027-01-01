import { useShop, money, Recommendations } from '@shop/kit';

export default function CartSummary() {
  const { totals, go } = useShop();
  return (
    <section className="cart-summary">
      <div className="row" data-jc="cart-subtotal" data-jc-label="Cart subtotal" data-jc-role="price">
        <span>Subtotal</span>
        <strong>{money(totals.subtotal)}</strong>
      </div>
      <p className="fine" data-jc="cart-note" data-jc-label="Cart footnote">
        Additional charges may apply.
      </p>
      <Recommendations />
      <div className="cart-story" data-jc="cart-story" data-jc-label="Brand story panel">
        <h3>Made slowly, on purpose</h3>
        <p>Every piece passes through nine pairs of hands before it reaches yours.</p>
      </div>
      <button
        className="quiet-link"
        data-jc="checkout-button"
        data-jc-label="Checkout button"
        data-jc-role="primary"
        onClick={() => go('account')}
      >
        Continue
      </button>
    </section>
  );
}
