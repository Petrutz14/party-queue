import { useEffect, useRef, useState } from 'react';
import { AddTrack } from './AddTrack.jsx';
import { shareUrl } from './api.js';
import { Logo } from './Art.jsx';
import { Chat } from './Chat.jsx';
import { Entry } from './Entry.jsx';
import { NowPlaying } from './NowPlaying.jsx';
import { Queue } from './Queue.jsx';
import { useRoom } from './useRoom.js';

function Invite({ code }) {
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    shareUrl(code).then(setUrl);
  }, [code]);

  async function copy() {
    inputRef.current.select();
    // navigator.clipboard only exists on https and localhost.
    if (!navigator.clipboard) return setCopied(document.execCommand('copy'));
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="invite">
      <h2>Invite</h2>
      <p className="room-code">{code}</p>
      <div className="copy-row">
        <input ref={inputRef} readOnly value={url} aria-label="Invite link" />
        <button onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
    </section>
  );
}

function People({ members, hostId, userId }) {
  return (
    <section className="crowd">
      <h2>In the room ({members.length})</h2>
      <ul className="people">
        {members.map((m) => (
          <li key={m.id}>
            {m.name}
            {m.id === userId && ' (you)'}
            {m.id === hostId && <span className="tag">Host</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Room({ code, name, player, onUnverified, onLeave }) {
  const { state, messages, userId, connected, closedMessage, error, audio, send } =
    useRoom(code, name, player, onUnverified);

  if (closedMessage) {
    return (
      <Entry>
        <div className="entry-form">
          <h1>Room unavailable</h1>
          <p>{closedMessage}</p>
          <button className="primary" onClick={onLeave}>Back to start</button>
        </div>
      </Entry>
    );
  }
  if (!state) return <Entry><p role="status">Connecting to room {code}…</p></Entry>;

  const closeRoom = () => {
    if (confirm('Close this room for everyone? Its queue and uploaded files will be deleted.')) send({ type: 'close' });
  };

  return (
    <main className="room">
      <header className="room-header">
        <Logo />
        <h1>{state.name}</h1>
        <div>
          {userId === state.hostId && <button className="link" onClick={closeRoom}>Close room</button>}
          <button className="link" onClick={onLeave}>Leave</button>
        </div>
      </header>
      {!connected && <p className="banner" role="status">Connection lost. Reconnecting…</p>}

      <NowPlaying state={state} userId={userId} player={player} audio={audio} send={send} />

      <div className="columns">
        <Queue state={state} userId={userId} send={send} />
        <aside>
          <AddTrack code={code} />
          <Chat messages={messages} userId={userId} connected={connected} send={send} />
          <Invite code={code} />
          <People members={state.members} hostId={state.hostId} userId={userId} />
        </aside>
      </div>
      {error && <p className="toast" role="alert">{error}</p>}
    </main>
  );
}
