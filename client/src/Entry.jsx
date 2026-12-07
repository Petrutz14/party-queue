import { useState } from 'react';
import { createRoom, savedName } from './api.js';
import { BeachScene, BoomboxScene, CarScene, HotelScene, Logo } from './Art.jsx';
import { HumanCheck, useHuman } from './HumanCheck.jsx';

export function Entry({ children }) {
  return (
    <main className="entry">
      <div className="collage">
        <BeachScene className="beach" />
        <HotelScene className="hotel" />
        <CarScene className="car" />
        <BoomboxScene className="box" />
        <Logo />
      </div>
      <div className="entry-body">{children}</div>
    </main>
  );
}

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
  const [human, setHuman] = useHuman();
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
      if (err.status === 403) setHuman(false);
      setBusy(false);
    }
  }

  return (
    <Entry>
      <form className="entry-form" onSubmit={create}>
        <h1>Start a room</h1>
        <p>One queue, played in time on every phone and laptop in the room.</p>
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
        {human === false && <HumanCheck onPass={() => setHuman(true)} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !human || !name.trim() || !roomName.trim()}>Create room</button>
        <small>Rooms are deleted after 24 hours with nobody in them.</small>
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
    </Entry>
  );
}

export function Join({ code, onJoin, onBack }) {
  const [name, setName] = useState(savedName);
  const [human, setHuman] = useHuman();
  return (
    <Entry>
      <form
        className="entry-form"
        onSubmit={(e) => {
          e.preventDefault();
          onJoin(name.trim());
        }}
      >
        <h1>Join room {code}</h1>
        <p>Music may start as soon as you join, so check your volume.</p>
        <NameField value={name} onChange={setName} />
        {human === false && <HumanCheck onPass={() => setHuman(true)} />}
        <button className="primary" disabled={!human || !name.trim()}>Join room</button>
      </form>
      <button className="link" onClick={onBack}>Start your own room</button>
    </Entry>
  );
}
