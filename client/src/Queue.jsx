import { Star } from './Art.jsx';
import { formatTime } from './format.js';

export function Queue({ state, userId, send }) {
  return (
    <section className="queue">
      <h2>Up next</h2>
      {state.queue.length === 0 && <p>The queue is empty. Add a track to keep the music going.</p>}
      <ol>
        {state.queue.map((track) => (
          <li key={track.id} className="track">
            <button
              className="vote"
              aria-pressed={track.votes.includes(userId)}
              aria-label={`Vote for ${track.title}. Votes: ${track.votes.length}`}
              onClick={() => send({ type: 'vote', trackId: track.id })}
            >
              <Star />
              {track.votes.length}
            </button>
            <div className="track-text">
              <strong>{track.title}</strong>
              <span>{track.artist && `${track.artist}, `}added by {track.addedByName}</span>
            </div>
            <span className="duration">{formatTime(track.duration)}</span>
            {(userId === state.hostId || userId === track.addedBy) && (
              <button
                className="remove"
                aria-label={`Remove ${track.title}`}
                onClick={() => send({ type: 'remove', trackId: track.id })}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
