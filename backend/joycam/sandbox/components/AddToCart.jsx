import { useShop } from '@shop/kit';

export default function AddToCart() {
  const { product, addToCart } = useShop();
  return (
    <div className="add-to-cart">
      <button
        className="btn btn-primary"
        data-jc="add-button"
        data-jc-label="Add button"
        data-jc-role="primary"
        disabled={!product.stock}
        onClick={() => addToCart(product.id)}
      >
        Add
      </button>
    </div>
  );
}
