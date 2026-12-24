import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import { formatDateTime } from './bookingText';

export default function Messages({ user, onRead }) {
  const [partners, setPartners] = useState(null);
  const [messages, setMessages] = useState([]);
  const [current, setCurrent] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  const load = useCallback(async () => {
    const [p, m] = await Promise.all([
      supabase.rpc('chat_partners'),
      supabase.from('messages').select('id, sender_id, recipient_id, body, created_at, read_at')
        .order('created_at', { ascending: true }).limit(500),
    ]);
    if (p.error) setError(p.error.message);
    else setPartners(p.data);
    if (!m.error) setMessages(m.data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 6000);
    return () => clearInterval(timer);
  }, [load]);

  const thread = current ? messages.filter((m) => m.sender_id === current || m.recipient_id === current) : [];
  const unreadFromCurrent = current
    ? thread.filter((m) => m.recipient_id === user.id && !m.read_at).length
    : 0;

  useEffect(() => {
    if (!current || unreadFromCurrent === 0) return;
    supabase.rpc('mark_thread_read', { p_other: current }).then(() => {
      if (onRead) onRead();
      load();
    });
  }, [current, unreadFromCurrent, onRead, load]);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ block: 'end' });
  }, [thread.length, current]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('send_message', { p_to: current, p_body: text });
    if (err) setError(err.message);
    else setText('');
    setBusy(false);
    load();
  }

  if (!partners) return <p className={error ? 'error' : ''}>{error || 'Loading messages...'}</p>;

  const rows = partners.map((p) => {
    const mine = messages.filter((m) => m.sender_id === p.other_id || m.recipient_id === p.other_id);
    return {
      ...p,
      last: mine.length ? mine[mine.length - 1] : null,
      unread: mine.filter((m) => m.recipient_id === user.id && !m.read_at).length,
    };
  }).sort((a, b) => (b.last ? Date.parse(b.last.created_at) : 0) - (a.last ? Date.parse(a.last.created_at) : 0));
  const active = rows.find((r) => r.other_id === current);

  return (
    <section>
      <h2>Messages</h2>
      <p className="muted">You can chat with a vet or shelter you have a booking, order or boarding request with.</p>
      {error && <p className="error">{error}</p>}
      {rows.length === 0 && (
        <div className="empty"><p>No chats yet. Book an appointment, place an order or request boarding first.</p></div>
      )}
      {rows.length > 0 && (
        <div className="chat">
          <div className={'chat-list' + (active ? ' hide-small' : '')}>
            {rows.map((r) => (
              <button type="button" key={r.other_id}
                className={'chat-row' + (r.other_id === current ? ' active' : '')}
                onClick={() => setCurrent(r.other_id)}>
                <strong>{r.other_name || 'Contact'}</strong>
                {r.unread > 0 && <span className="badge">{r.unread}</span>}
                <span className="muted">{r.last ? r.last.body.slice(0, 40) : 'Start a chat'}</span>
              </button>
            ))}
          </div>
          <div className={'chat-pane' + (active ? '' : ' hide-small')}>
            {!active && <p className="muted">Choose a chat on the left.</p>}
            {active && (
              <>
                <div className="chat-head">
                  <button type="button" className="secondary small show-small" onClick={() => setCurrent(null)}>Back</button>
                  <strong>{active.other_name}</strong>
                </div>
                <div className="chat-body">
                  {thread.length === 0 && <p className="muted">Say hello.</p>}
                  {thread.map((m) => (
                    <div key={m.id} className={'bubble' + (m.sender_id === user.id ? ' mine' : '')}>
                      <p>{m.body}</p>
                      <span className="muted">{formatDateTime(m.created_at)}</span>
                    </div>
                  ))}
                  <div ref={endRef} />
                </div>
                <form className="chat-form" onSubmit={send}>
                  <input value={text} maxLength={1000} placeholder="Write a message" onChange={(e) => setText(e.target.value)} />
                  <button type="submit" disabled={busy || !text.trim()}>Send</button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
