import { useState } from 'react';
import { createRoom, savedName } from './api.js';

function NameField({ value, onChange }) {
  return (
    <label className="field">
      Your name
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={30} required autoComplete="nickname" />
    </label>
  );
}

const MODES = [
  { value: 'host', title: 'Host controls', detail: 'Only you can pause, skip and seek.' },
  { value: 'vote', title: 'Room votes', detail: 'Pausing and skipping need a majority. You get one vote too.' },
];

export function Home({ onCreated, onCode }) {
  const [name, setName] = useState(savedName);
  const [roomName, setRoomName] = useState('');
  const [mode, setMode] = useState('host');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await createRoom(roomName, mode), name.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="entry">
      <header>
        <h1>Party Queue</h1>
        <p>One queue, played in time on every device in the room.</p>
      </header>

      <form className="card" onSubmit={create}>
        <h2>Start a room</h2>
        <NameField value={name} onChange={setName} />
        <label className="field">
          Room name
          <input value={roomName} onChange={(e) => setRoomName(e.target.value)} maxLength={60} required />
        </label>
        <fieldset className="modes">
          <legend>Who controls playback?</legend>
          {MODES.map((m) => (
            <label key={m.value} className="mode">
              <input type="radio" name="mode" checked={mode === m.value} onChange={() => setMode(m.value)} />
              <span>
                <strong>{m.title}</strong>
                {m.detail}
              </span>
            </label>
          ))}
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !name.trim() || !roomName.trim()}>Create room</button>
      </form>

      <form
        className="code-form"
        onSubmit={(e) => {
          e.preventDefault();
          onCode(code);
        }}
      >
        <label htmlFor="code">Have a room code?</label>
        <input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={6}
          pattern="[A-Z0-9]{6}"
          title="Six letters or numbers"
          required
          autoComplete="off"
        />
        <button>Go to room</button>
      </form>
    </main>
  );
}

export function Join({ code, onJoin, onBack }) {
  const [name, setName] = useState(savedName);
  return (
    <main className="entry">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          onJoin(name.trim());
        }}
      >
        <h1 className="card-title">Join room {code}</h1>
        <p>Music may start as soon as you join, so check your volume.</p>
        <NameField value={name} onChange={setName} />
        <button className="primary" disabled={!name.trim()}>Join room</button>
      </form>
      <button className="link" onClick={onBack}>Start your own room</button>
    </main>
  );
}
