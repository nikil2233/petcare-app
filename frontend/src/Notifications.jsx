import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { formatDateTime } from './bookingText';

export default function Notifications({ go, onRead }) {
  const [items, setItems] = useState(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, title, body, link, read_at, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) setMessage(error.message);
    else setItems(data);
    return data;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      const data = await load();
      if (cancelled || !data || !data.some((n) => !n.read_at)) return;
      await supabase.rpc('mark_notifications_read');
      if (onRead) onRead();
    }
    start();
    const timer = setInterval(load, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [load, onRead]);

  if (!items) return <p className={message ? 'error' : ''}>{message || 'Loading...'}</p>;

  return (
    <section>
      <h2>Notifications</h2>
      <p className="muted">Updates about your bookings, orders and boarding.</p>
      {message && <p className="error">{message}</p>}
      {items.length === 0 && <div className="empty"><p>Nothing yet. Updates will show here.</p></div>}
      {items.map((n) => (
        <article className={'note-card' + (n.read_at ? '' : ' unread')} key={n.id}>
          <div>
            <strong>{n.title}</strong>
            {n.body && <p>{n.body}</p>}
            <p className="muted">{formatDateTime(n.created_at)}</p>
          </div>
          {n.link && go && (
            <button type="button" className="secondary small" onClick={() => go(n.link)}>Open</button>
          )}
        </article>
      ))}
    </section>
  );
}
