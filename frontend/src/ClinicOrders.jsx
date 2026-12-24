import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { money, statusLabel, formatWhen, DECLINE_REASONS } from './shopText';

const NEXT = {
  placed: { to: 'accepted', label: 'Accept order' },
  accepted: { to: 'ready', label: null }, // label depends on delivery or pickup
  ready: { to: 'completed', label: 'Mark completed' },
};

export default function ClinicOrders() {
  const [orders, setOrders] = useState(null);
  const [message, setMessage] = useState('');
  const [declining, setDeclining] = useState(null);
  const [reason, setReason] = useState('out_of_stock');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('orders')
      .select('id, customer_name, status, fulfilment, address_line, city, phone, note, total, cancelled_by, decline_reason, created_at, order_items(id, name, price, quantity)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) setMessage(error.message);
    else setOrders(data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  async function move(id, status, why) {
    setMessage('');
    const { error } = await supabase.rpc('update_order_status', { p_id: id, p_status: status, p_reason: why ?? null });
    if (error) setMessage(error.message);
    setDeclining(null);
    load();
  }

  if (!orders) return <p className={message ? 'error' : ''}>{message || 'Loading orders...'}</p>;

  return (
    <section>
      <h2>Orders</h2>
      <p className="muted">Orders from owners for your clinic's products. This page updates by itself.</p>
      {message && <p className="error">{message}</p>}
      {orders.length === 0 && <div className="empty"><p>No orders yet.</p></div>}
      {orders.map((o) => {
        const step = NEXT[o.status];
        const nextLabel = step && (step.label || (o.fulfilment === 'delivery' ? 'Mark out for delivery' : 'Mark ready to collect'));
        return (
          <article className={'order-card' + (o.status === 'placed' ? ' new' : '')} key={o.id}>
            <div className="order-head">
              <div>
                <strong>{o.customer_name || 'Customer'}</strong>
                <p className="muted">Order {o.id} · {formatWhen(o.created_at)}</p>
              </div>
              <span className={'order-status ' + o.status}>{statusLabel(o, true)}</span>
            </div>
            <ul className="order-lines">
              {o.order_items.map((i) => (
                <li key={i.id}><span>{i.quantity} × {i.name}</span><span>{money(i.price * i.quantity)}</span></li>
              ))}
            </ul>
            <p className="cart-total">Total <strong>{money(o.total)}</strong> · customer pays cash</p>
            <p>
              <strong>{o.fulfilment === 'delivery' ? 'Deliver to: ' : 'Customer will collect. '}</strong>
              {o.fulfilment === 'delivery' && [o.address_line, o.city].filter(Boolean).join(', ')}
            </p>
            <p><a className="vet-phone" href={'tel:' + o.phone}>Call {o.phone}</a></p>
            {o.note && <p className="muted">Note: {o.note}</p>}
            {o.status === 'cancelled' && (
              <p className="muted">
                {o.cancelled_by === 'owner' ? 'The customer cancelled.' : 'You declined: ' + (DECLINE_REASONS[o.decline_reason] || '')}
              </p>
            )}
            {step && declining !== o.id && (
              <div className="form-row">
                <button type="button" className="small" onClick={() => move(o.id, step.to)}>{nextLabel}</button>
                {(o.status === 'placed' || o.status === 'accepted') && (
                  <button type="button" className="secondary small" onClick={() => { setDeclining(o.id); setReason('out_of_stock'); }}>
                    {o.status === 'placed' ? 'Decline' : 'Cancel order'}
                  </button>
                )}
              </div>
            )}
            {declining === o.id && (
              <div className="form-row">
                <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
                  {Object.entries(DECLINE_REASONS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
                <button type="button" className="danger small" onClick={() => move(o.id, 'cancelled', reason)}>Confirm</button>
                <button type="button" className="secondary small" onClick={() => setDeclining(null)}>Back</button>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
