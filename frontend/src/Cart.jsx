import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { money } from './shopText';
import ProductImage from './ProductImage';

function Checkout({ clinicId, clinicName, total, defaults, onOrdered, onCancel }) {
  const [fulfilment, setFulfilment] = useState('delivery');
  const [address, setAddress] = useState(defaults.address_line);
  const [city, setCity] = useState(defaults.city);
  const [phone, setPhone] = useState(defaults.phone);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const { error } = await supabase.rpc('place_order', {
      p_clinic_id: clinicId,
      p_fulfilment: fulfilment,
      p_address: address,
      p_city: city,
      p_phone: phone,
      p_note: note,
    });
    if (error) {
      setMessage(error.message);
      setBusy(false);
    } else {
      onOrdered(clinicId);
    }
  }

  return (
    <form className="checkout" onSubmit={submit}>
      <h4>Check out from {clinicName}</h4>
      <div className="mode" role="radiogroup" aria-label="How do you want it?">
        <button type="button" role="radio" aria-checked={fulfilment === 'delivery'}
          className={fulfilment === 'delivery' ? 'on' : ''} onClick={() => setFulfilment('delivery')}>
          Delivery to me
        </button>
        <button type="button" role="radio" aria-checked={fulfilment === 'pickup'}
          className={fulfilment === 'pickup' ? 'on' : ''} onClick={() => setFulfilment('pickup')}>
          I will collect it
        </button>
      </div>
      {fulfilment === 'delivery' && (
        <>
          <input placeholder="Delivery address" value={address} onChange={(e) => setAddress(e.target.value)} required />
          <input placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} required />
        </>
      )}
      <input type="tel" placeholder="Phone number the clinic can call" value={phone}
        onChange={(e) => setPhone(e.target.value)} required />
      <input placeholder="Note for the clinic (optional)" maxLength={300} value={note}
        onChange={(e) => setNote(e.target.value)} />
      <p className="muted">
        Payment: cash when you {fulfilment === 'delivery' ? 'receive' : 'collect'} your order. Total {money(total)}.
      </p>
      <div className="form-row">
        <button type="submit" disabled={busy}>{busy ? 'Placing order...' : 'Place order'}</button>
        <button type="button" className="secondary" onClick={onCancel}>Back to cart</button>
      </div>
      {message && <p className="error">{message}</p>}
    </form>
  );
}

export default function Cart({ user, products, cart, setQuantity, onRemove, onOrdered, goBrowse }) {
  const [defaults, setDefaults] = useState({ address_line: '', city: '', phone: '' });
  const [checkoutClinic, setCheckoutClinic] = useState(null);

  useEffect(() => {
    supabase
      .from('profiles')
      .select('address_line, city, phone')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (data) setDefaults({ address_line: data.address_line ?? '', city: data.city ?? '', phone: data.phone ?? '' });
      });
  }, [user.id]);

  // Group cart lines by clinic.
  const lines = cart
    .map((c) => ({ ...c, product: products.find((p) => p.id === c.product_id) }))
    .filter((l) => l.product);
  const groups = new Map();
  lines.forEach((l) => {
    if (!groups.has(l.product.clinic_id)) groups.set(l.product.clinic_id, { id: l.product.clinic_id, name: l.product.clinic_name, lines: [] });
    groups.get(l.product.clinic_id).lines.push(l);
  });

  return (
    <section>
      <h2>Cart</h2>
      <p className="muted">Each clinic gets its own order, so you check out clinic by clinic.</p>
      {groups.size === 0 && (
        <div className="empty">
          <p>Your cart is empty.</p>
          <button type="button" className="small" onClick={goBrowse}>Browse products</button>
        </div>
      )}
      {[...groups.values()].map((g) => {
        const total = g.lines.reduce((sum, l) => sum + l.product.price * l.quantity, 0);
        const outOfStock = g.lines.some((l) => !l.product.in_stock);
        return (
          <div className="cart-group" key={g.id}>
            <h3>{g.name}</h3>
            {g.lines.map((l) => (
              <div className="cart-line" key={l.product_id}>
                <ProductImage product={l.product} className="cart-img" />
                <div className="cart-info">
                  <strong>{l.product.name}</strong>
                  <span className="muted">{money(l.product.price)} each</span>
                  {!l.product.in_stock && <span className="badge-stock out">Out of stock. Remove it to continue.</span>}
                </div>
                <div className="qty" role="group" aria-label={'Quantity of ' + l.product.name}>
                  <button type="button" className="secondary small" aria-label="One less"
                    disabled={l.quantity <= 1} onClick={() => setQuantity(l.product_id, l.quantity - 1)}>−</button>
                  <span>{l.quantity}</span>
                  <button type="button" className="secondary small" aria-label="One more"
                    disabled={l.quantity >= 20} onClick={() => setQuantity(l.product_id, l.quantity + 1)}>+</button>
                </div>
                <strong className="line-total">{money(l.product.price * l.quantity)}</strong>
                <button type="button" className="secondary small" onClick={() => onRemove(l.product_id)}>Remove</button>
              </div>
            ))}
            <p className="cart-total">Total <strong>{money(total)}</strong></p>
            {checkoutClinic === g.id ? (
              <Checkout clinicId={g.id} clinicName={g.name} total={total} defaults={defaults}
                onOrdered={onOrdered} onCancel={() => setCheckoutClinic(null)} />
            ) : (
              <button type="button" disabled={outOfStock} onClick={() => setCheckoutClinic(g.id)}>
                Check out from {g.name}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
