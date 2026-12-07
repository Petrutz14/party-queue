import { useEffect, useState } from 'react';
import { saveName } from './api.js';
import { ClockSync } from './clock.js';
import { Home, Join } from './Entry.jsx';
import { SyncPlayer } from './player.js';
import { Room } from './Room.jsx';

const codeFromPath = () => location.pathname.match(/^\/room\/([A-Za-z0-9]{6})\/?$/)?.[1].toUpperCase() ?? null;

export function App() {
  const [code, setCode] = useState(codeFromPath);
  const [session, setSession] = useState(null);

  function leave() {
    if (session && session.player.ctx.state !== 'closed') session.player.destroy();
    setSession(null);
  }

  useEffect(() => {
    const onPopState = () => {
      leave();
      setCode(codeFromPath());
    };
    addEventListener('popstate', onPopState);
    return () => removeEventListener('popstate', onPopState);
  });

  function go(nextCode) {
    history.pushState(null, '', nextCode ? `/room/${nextCode}` : '/');
    setCode(nextCode);
  }

  // Browsers only allow sound after a user gesture, so call this from a click or submit.
  function enter(name) {
    saveName(name);
    const player = new SyncPlayer(new ClockSync());
    player.unlock();
    setSession({ name, player });
  }

  if (code && session) {
    return (
      <Room
        code={code}
        name={session.name}
        player={session.player}
        onUnverified={leave}
        onLeave={() => {
          leave();
          go(null);
        }}
      />
    );
  }
  if (code) return <Join code={code} onJoin={enter} onBack={() => go(null)} />;
  return (
    <Home
      onCreated={(newCode, name) => {
        enter(name);
        go(newCode);
      }}
      onCode={go}
    />
  );
}
