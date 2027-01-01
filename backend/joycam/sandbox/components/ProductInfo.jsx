import { useShop, money } from '@shop/kit';

export default function ProductInfo() {
  const { product } = useShop();
  return (
    <section className="product-info">
      <h1>{product.name}</h1>
      <p className="product-price" data-jc="product-price" data-jc-label="Product price" data-jc-role="price">
        {money(product.price)}
      </p>
      <p className="product-copy" data-jc="product-copy" data-jc-label="Product description">
        {product.copy}
      </p>
      <dl className="specs" data-jc="product-specs" data-jc-label="Product specifications">
        <div><dt>Material</dt><dd>{product.material}</dd></div>
        <div><dt>Size</dt><dd>{product.size}</dd></div>
        <div><dt>Availability</dt><dd>{product.stock ? 'In stock' : 'Back in March'}</dd></div>
      </dl>
    </section>
  );
}
