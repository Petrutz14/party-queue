import { useLayoutEffect, useRef, useState } from 'react';

const formatClock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function Chat({ messages, userId, connected, send }) {
  const [text, setText] = useState('');
  const listRef = useRef(null);
  const atBottom = useRef(true);

  // Follow new messages, unless the reader has scrolled up to older ones.
  useLayoutEffect(() => {
    if (atBottom.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  function submit(event) {
    event.preventDefault();
    if (!text.trim() || !connected) return;
    atBottom.current = true;
    send({ type: 'chat', body: text });
    setText('');
  }

  return (
    <section className="chat">
      <h2>Chat</h2>
      <div
        ref={listRef}
        className="messages"
        role="log"
        aria-label="Messages"
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {messages.length === 0 && <p>No messages yet. Say hi to the room.</p>}
        {messages.map((m) => (
          <p key={m.id}>
            <strong>{m.userId === userId ? 'You' : m.name}</strong> <time>{formatClock(m.sentAt)}</time>
            <span>{m.body}</span>
          </p>
        ))}
      </div>
      <form className="copy-row" onSubmit={submit}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          aria-label="Message"
          placeholder="Message the room"
          autoComplete="off"
        />
        <button disabled={!connected || !text.trim()}>Send</button>
      </form>
    </section>
  );
}
