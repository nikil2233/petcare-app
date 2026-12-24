import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { money, statusLabel, formatWhen, DECLINE_REASONS } from './shopText';

export default function MyOrders({ goBrowse }) {
  const [orders, setOrders] = useState(null);
  const [message, setMessage] = useState('');
  const [confirmId, setConfirmId] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('orders')
      .select('id, clinic_name, status, fulfilment, address_line, city, phone, note, total, cancelled_by, decline_reason, created_at, order_items(id, name, price, quantity)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) setMessage(error.message);
    else setOrders(data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  async function cancel(id) {
    setMessage('');
    const { error } = await supabase.rpc('cancel_order', { p_id: id });
    if (error) setMessage(error.message);
    setConfirmId(null);
    load();
  }

  if (!orders) return <p className={message ? 'error' : ''}>{message || 'Loading your orders...'}</p>;

  return (
    <section>
      <h2>My orders</h2>
      <p className="muted">This page updates by itself.</p>
      {message && <p className="error">{message}</p>}
      {orders.length === 0 && (
        <div className="empty">
          <p>You have not ordered anything yet.</p>
          <button type="button" className="small" onClick={goBrowse}>Browse products</button>
        </div>
      )}
      {orders.map((o) => (
        <article className="order-card" key={o.id}>
          <div className="order-head">
            <div>
              <strong>{o.clinic_name}</strong>
              <p className="muted">Order {o.id} · {formatWhen(o.created_at)}</p>
            </div>
            <span className={'order-status ' + o.status}>{statusLabel(o, false)}</span>
          </div>
          <ul className="order-lines">
            {o.order_items.map((i) => (
              <li key={i.id}><span>{i.quantity} × {i.name}</span><span>{money(i.price * i.quantity)}</span></li>
            ))}
          </ul>
          <p className="cart-total">Total <strong>{money(o.total)}</strong> · pay with cash</p>
          <p className="muted">
            {o.fulfilment === 'delivery' ? 'Delivery to ' + [o.address_line, o.city].filter(Boolean).join(', ') : 'You will collect it from the clinic'}
          </p>
          {o.status === 'cancelled' && o.cancelled_by === 'clinic' && o.decline_reason && (
            <p className="error">{DECLINE_REASONS[o.decline_reason]}</p>
          )}
          {o.status === 'placed' && (
            confirmId === o.id ? (
              <div className="form-row">
                <button type="button" className="danger small" onClick={() => cancel(o.id)}>Yes, cancel this order</button>
                <button type="button" className="secondary small" onClick={() => setConfirmId(null)}>Keep it</button>
              </div>
            ) : (
              <button type="button" className="secondary small" onClick={() => setConfirmId(o.id)}>Cancel order</button>
            )
          )}
        </article>
      ))}
    </section>
  );
}
