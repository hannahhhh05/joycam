import { useShop, Field } from '@shop/kit';
import { useState } from 'react';

export default function AccountGate() {
  const { createAccount, go } = useShop();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <section className="gate" data-jc="account-gate" data-jc-label="Account creation form" data-jc-role="gate">
      <h1>Create your account</h1>
      <p>You need an Oda &amp; Fern account to place an order.</p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          createAccount({ email, password });
        }}
      >
        <Field name="account-email" label="Email" value={email} onChange={setEmail} />
        <Field name="account-password" label="Password" type="password" value={password} onChange={setPassword} />
        <button className="btn btn-primary" data-jc="account-continue" data-jc-label="Create account button" data-jc-role="primary">
          Create account
        </button>
      </form>
    </section>
  );
}
