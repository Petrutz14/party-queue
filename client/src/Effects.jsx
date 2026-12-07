import { EFFECTS } from './effects.js';

export function Effects({ state, userId, send }) {
  const { effect: active, effectVotes, votesNeeded } = state;
  const voting = state.mode === 'vote';

  if (!voting && userId !== state.hostId) {
    if (active === 'none') return null;
    return <p className="effects">Effect: <strong>{EFFECTS.find((e) => e.id === active).label}</strong></p>;
  }
  return (
    <fieldset className="effects">
      <legend>{voting ? 'Vote for an effect' : 'Effect for everyone'}</legend>
      {EFFECTS.map(({ id, label }) => {
        const votes = Object.values(effectVotes).filter((v) => v === id).length;
        const pick = () => send({ type: 'effect', effect: id });
        if (!voting) return <button key={id} aria-pressed={id === active} onClick={pick}>{label}</button>;
        if (id === active) return <button key={id} className="active" disabled>{label}, playing now</button>;
        return (
          <button key={id} aria-pressed={effectVotes[userId] === id} onClick={pick}>
            {label} <span className="tally">{votes}/{votesNeeded}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
