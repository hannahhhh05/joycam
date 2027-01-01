"""Source transformations used when no LLM is configured.

These are real edits applied to the component source that was just read: each `find` must match exactly
once or the edit is refused. They are a fixed library, and the interface says so. With an Anthropic key
configured, Claude writes the edits instead and goes through the same checks.
"""

LIBRARY = {
    "discoverability": [
        {"id": "checkout-first", "file": "CartSummary.jsx", "title": "Put checkout directly under the subtotal",
         "explanation": "The button sat below recommendations and a brand story, styled as plain text. It now follows the subtotal, looks like the main action and says what happens next.",
         "edits": [
             ("""      <button
        className="quiet-link"
        data-jc="checkout-button"
        data-jc-label="Checkout button"
        data-jc-role="primary"
        onClick={() => go('account')}
      >
        Continue
      </button>
""", ""),
             ("""      <p className="fine" data-jc="cart-note" data-jc-label="Cart footnote">
        Additional charges may apply.
      </p>
""", """      <button
        className="btn btn-primary btn-wide"
        data-jc="checkout-button"
        data-jc-label="Checkout button"
        data-jc-role="primary"
        onClick={() => go('account')}
      >
        Go to checkout
      </button>
      <p className="fine" data-jc="cart-note" data-jc-label="Cart footnote">
        Additional charges may apply.
      </p>
""")]},
        {"id": "checkout-sticky", "file": "CartSummary.jsx", "title": "Keep checkout visible in a fixed bar",
         "explanation": "Leaves the page order alone and pins the checkout button to the bottom of the window, so it is reachable from any scroll position.",
         "edits": [
             ("""      <button
        className="quiet-link\"""", """      <button
        className="btn btn-primary btn-sticky\""""),
             ("""        Continue
      </button>""", """        Go to checkout
      </button>""")]},
    ],
    "unexpected_cost": [
        {"id": "cost-in-cart", "file": "CartSummary.jsx", "title": "Show delivery, handling and total in the cart",
         "explanation": "The cart only said that additional charges may apply. It now lists the same delivery, handling and total that checkout uses, so nothing new appears later.",
         "edits": [
             ("""      <p className="fine" data-jc="cart-note" data-jc-label="Cart footnote">
        Additional charges may apply.
      </p>
""", """      <div className="row" data-jc="cart-delivery" data-jc-label="Cart delivery cost" data-jc-role="price">
        <span>Delivery and handling</span>
        <span>{money(totals.delivery + totals.handling)}</span>
      </div>
      <div className="row row-total" data-jc="cart-total" data-jc-label="Cart total" data-jc-role="price">
        <span>Total</span>
        <strong>{money(totals.total)}</strong>
      </div>
""")]},
        {"id": "cost-on-product", "file": "ProductInfo.jsx", "title": "State delivery cost next to the product price",
         "explanation": "People judged affordability from the product price alone. The delivered price is now visible before anything is added.",
         "edits": [
             ("""        {money(product.price)}
      </p>
""", """        {money(product.price)}
      </p>
      <p className="fine" data-jc="product-delivery" data-jc-label="Delivery cost note" data-jc-role="price">
        {money(product.price + DELIVERY + HANDLING)} delivered (includes {money(DELIVERY + HANDLING)} delivery and handling)
      </p>
"""),
             ("import { useShop, money } from '@shop/kit';", "import { useShop, money, DELIVERY, HANDLING } from '@shop/kit';")]},
    ],
    "account_barrier": [
        {"id": "guest-route", "file": "AccountGate.jsx", "title": "Let people check out as a guest",
         "explanation": "Adds a guest route above the form. Creating an account stays available but is no longer required.",
         "edits": [
             ("""      <h1>Create your account</h1>
      <p>You need an Oda &amp; Fern account to place an order.</p>
""", """      <h1>How would you like to check out?</h1>
      <button type="button" className="btn btn-primary btn-wide" data-jc="guest-checkout" data-jc-label="Guest checkout button" data-jc-role="primary" onClick={() => go('checkout')}>
        Continue as a guest
      </button>
      <p>Or create an Oda &amp; Fern account to track your orders.</p>
"""),
             ("""<button className="btn btn-primary" data-jc="account-continue\"""", """<button className="btn" data-jc="account-continue\"""")]},
        {"id": "explain-gate", "file": "AccountGate.jsx", "title": "Explain the account and allow skipping it",
         "explanation": "Keeps the form first but says why an account helps, and adds a skip link beneath it.",
         "edits": [
             ("""      <p>You need an Oda &amp; Fern account to place an order.</p>
""", """      <p>An account lets you track this order and return items. You can also skip this step.</p>
"""),
             ("""      </form>
""", """      </form>
      <button type="button" className="text-link" data-jc="guest-checkout" data-jc-label="Skip account link" data-jc-role="primary" onClick={() => go('checkout')}>
        Skip and continue as a guest
      </button>
""")]},
    ],
    "label_ambiguity": [
        {"id": "plain-labels", "file": "Nav.jsx", "title": "Use plain names in the menu",
         "explanation": "Replaces the brand words with the category names used elsewhere in the shop, and calls the cart a cart.",
         "edits": [("label: 'Gather'", "label: 'Kitchen'"), ("label: 'Glow'", "label: 'Lighting'"), ("label: 'Rest'", "label: 'Bedroom'"), ("        Your Edit\n", "        Cart\n")]},
        {"id": "hinted-labels", "file": "Nav.jsx", "title": "Keep the brand names and add what is inside",
         "explanation": "Keeps the brand voice but adds the category to each label, for teams that do not want to drop the names.",
         "edits": [("label: 'Gather'", "label: 'Gather (kitchen)'"), ("label: 'Glow'", "label: 'Glow (lighting)'"), ("label: 'Rest'", "label: 'Rest (bedroom)'"), ("        Your Edit\n", "        Your Edit (cart)\n")]},
    ],
    "missing_feedback": [
        {"id": "confirm-on-button", "file": "AddToCart.jsx", "title": "Confirm the add on the button and link to the cart",
         "explanation": "The button changed the cart silently. It now says how many are in the cart, announces it to screen readers and offers the next step.",
         "edits": [
             ("  const { product, addToCart } = useShop();", "  const { product, addToCart, quantityOf, go } = useShop();\n  const quantity = quantityOf(product.id);"),
             ("        Add\n", "        {quantity ? 'Add another' : 'Add to cart'}\n"),
             ("""      </button>
    </div>""", """      </button>
      <div role="status">
        {quantity > 0 && (
          <p className="added">
            {quantity} in your cart.{' '}
            <button className="text-link" data-jc="view-cart" data-jc-label="View cart link" data-jc-role="primary" onClick={() => go('cart')}>
              View cart
            </button>
          </p>
        )}
      </div>
    </div>""")]},
        {"id": "cart-count", "file": "Nav.jsx", "title": "Show the item count in the header",
         "explanation": "Leaves the product page alone and shows a running count beside the cart link, so each add visibly changes the page.",
         "edits": [("        Your Edit\n", "        Your Edit{itemCount > 0 ? ' (' + itemCount + ')' : ''}\n")]},
    ],
    "filter_semantics": [
        {"id": "price-ranges", "file": "Filters.jsx", "title": "Name filters by the price range they apply",
         "explanation": "Replaces the tier names with the actual price ranges, and the stock filter with plain words.",
         "edits": [("label: 'Tier I' ", "label: 'Under $50' "), ("label: 'Tier II' ", "label: '$50 to $90' "), ("label: 'Tier III' ", "label: 'Over $90' "),
                   ("        In rotation\n", "        In stock only\n"), ("{results.length}</span>", "{results.length} items</span>")]},
    ],
    "validation_message": [
        {"id": "inline-errors", "file": "CheckoutForm.jsx", "title": "Explain each error beside its field",
         "explanation": "One code covered every problem. Each rejected field now says what format it needs, and the phone field shows an example up front.",
         "edits": [
             ("Invalid input (E-04).", "Please fix the highlighted fields."),
             ("value={form.name} onChange={set('name')} />", "value={form.name} onChange={set('name')} error={errors.name} />"),
             ("value={form.address} onChange={set('address')} />", "value={form.address} onChange={set('address')} error={errors.address} />"),
             ("value={form.postcode} onChange={set('postcode')} />", "value={form.postcode} onChange={set('postcode')} error={errors.postcode} hint=\"6 digits\" />"),
             ("value={form.phone} onChange={set('phone')} />", "value={form.phone} onChange={set('phone')} error={errors.phone} hint=\"Include the country code and a space, like +65 91234567\" />")]},
        {"id": "accept-formats", "file": "CheckoutForm.jsx", "title": "Accept a local phone number and tidy it up",
         "explanation": "Instead of explaining the format, the form adds the country code itself when an 8 digit local number is entered.",
         "edits": [
             ("        setErrors(placeOrder(form));", "        const digits = form.phone.replace(/\\s/g, '');\n        const phone = /^\\d{8}$/.test(digits) ? '+65 ' + digits : form.phone;\n        setErrors(placeOrder({ ...form, phone }));")]},
    ],
}


def options(family: str) -> list[dict]:
    return LIBRARY.get(family, [])
