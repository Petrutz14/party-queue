import './capSetup.js';
import 'cap-widget';
import { useEffect, useState } from 'react';
import { confirmHuman, isHuman } from './api.js';

// `human` is null until the server says whether this browser has already passed the check.
export function useHuman() {
  const [human, setHuman] = useState(null);
  useEffect(() => {
    let current = true;
    isHuman().then((value) => current && setHuman(value));
    return () => (current = false);
  }, []);
  return [human, setHuman];
}

export function HumanCheck({ onPass }) {
  const [error, setError] = useState(null);
  // A confirmed failure needs a new widget, because the old one holds a used token.
  const [attempt, setAttempt] = useState(0);

  async function confirm(event) {
    setError(null);
    try {
      await confirmHuman(event.detail.token);
      onPass();
    } catch (err) {
      setError(err.message);
      setAttempt((n) => n + 1);
    }
  }

  return (
    <div className="human">
      <cap-widget
        key={attempt}
        data-cap-api-endpoint="/api/cap/"
        data-cap-i18n-initial-state="I'm a person"
        onsolve={confirm}
        onerror={() => setError("We couldn't confirm you're a person. Automated browsers and AI agents can't join; otherwise, try again.")}
      />
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
