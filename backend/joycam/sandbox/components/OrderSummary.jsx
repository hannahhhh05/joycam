import { useShop, money } from '@shop/kit';

export default function OrderSummary() {
  const { totals } = useShop();
  return (
    <aside className="order-summary" data-jc="order-summary" data-jc-label="Order summary" data-jc-role="price">
      <h2>Order</h2>
      <div className="row"><span>Items</span><span>{money(totals.subtotal)}</span></div>
      <div className="row"><span>Delivery</span><span>{money(totals.delivery)}</span></div>
      <div className="row"><span>Handling</span><span>{money(totals.handling)}</span></div>
      <div className="row row-total"><span>Total</span><strong>{money(totals.total)}</strong></div>
    </aside>
  );
}
