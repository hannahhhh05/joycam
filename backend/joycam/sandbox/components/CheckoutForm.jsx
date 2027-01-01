import { useShop, Field } from '@shop/kit';
import { useState } from 'react';

export default function CheckoutForm() {
  const { placeOrder } = useShop();
  const [form, setForm] = useState({ name: '', address: '', postcode: '', phone: '' });
  const [errors, setErrors] = useState({});
  const set = (key) => (value) => setForm({ ...form, [key]: value });
  return (
    <form
      className="checkout-form"
      data-jc="checkout-form"
      data-jc-label="Delivery details form"
      data-jc-role="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setErrors(placeOrder(form));
      }}
    >
      <h1>Delivery details</h1>
      {Object.keys(errors).length > 0 && (
        <p className="form-error" role="alert">Invalid input (E-04).</p>
      )}
      <Field name="name" label="Name" value={form.name} onChange={set('name')} />
      <Field name="address" label="Address" value={form.address} onChange={set('address')} />
      <Field name="postcode" label="Postcode" value={form.postcode} onChange={set('postcode')} />
      <Field name="phone" label="Phone" value={form.phone} onChange={set('phone')} />
      <button className="btn btn-primary" data-jc="place-order" data-jc-label="Place order button" data-jc-role="primary">
        Place order
      </button>
    </form>
  );
}
