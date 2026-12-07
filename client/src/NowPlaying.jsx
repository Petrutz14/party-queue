import { useEffect, useState } from 'react';
import { Car, StripScene } from './Art.jsx';
import { Effects } from './Effects.jsx';
import { formatTime } from './format.js';
import { Visualizer } from './Visualizer.jsx';

function usePosition(playback, duration, clock) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (playback.status !== 'playing') return;
    const timer = setInterval(() => redraw((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [playback.status]);
  if (playback.status !== 'playing') return playback.position;
  return Math.min(duration, Math.max(0, (clock.now() - playback.startedAt) / 1000));
}

function syncLabel({ phase, drift, rtt }) {
  if (phase === 'loading') return 'Loading audio…';
  if (phase === 'failed') return "This browser couldn't play this track.";
  if (rtt === null) return 'Syncing clock…';
  const roundTrip = `${rtt.toFixed(0)} ms round trip`;
  return drift === null
    ? `Clock synced, ${roundTrip}`
    : `${Math.abs(drift * 1000).toFixed(0)} ms from room time, ${roundTrip}`;
}

// The dashboard goes inside so its clock can follow the car while the host drags it.
function Road({ trackId, position, duration, canSeek, onSeek, children }) {
  const [drag, setDrag] = useState(null);
  // A drag left over from the previous track doesn't count.
  const dragging = drag?.trackId === trackId ? drag.to : null;
  const shown = dragging ?? position;
  const commit = () => {
    if (dragging === null) return;
    onSeek(dragging);
    setDrag(null);
  };
  return (
    <>
      <div className={dragging === null ? 'road' : 'road held'} style={{ '--done': Math.min(1, shown / duration) }}>
        <Car />
        {canSeek ? (
          <input
            type="range"
            aria-label="Seek"
            aria-valuetext={formatTime(shown)}
            min={0}
            max={duration}
            step={1}
            value={shown}
            onChange={(e) => {
              // On release the browser also sends a 'change', which would start a new drag at the old position.
              if (e.nativeEvent.type === 'input') setDrag({ trackId, to: Number(e.target.value) });
            }}
            onPointerUp={commit}
            onPointerCancel={commit}
            onKeyUp={commit}
            onBlur={commit}
          />
        ) : (
          <progress aria-label="Track position" max={duration} value={position} />
        )}
      </div>
      <div className="dash">
        <span className="time">{formatTime(shown)} / {formatTime(duration)}</span>
        {children}
      </div>
    </>
  );
}

function Volume({ player }) {
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('party-volume') ?? 0.8));
  useEffect(() => {
    player.setVolume(volume);
    localStorage.setItem('party-volume', volume);
  }, [player, volume]);
  return (
    <label className="volume">
      Your volume
      <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
    </label>
  );
}

function VoteButton({ label, votes, needed, userId, onClick }) {
  return (
    <button aria-pressed={votes.includes(userId)} onClick={onClick}>
      {label} <span className="tally">{votes.length}/{needed}</span>
    </button>
  );
}

export function NowPlaying({ state, userId, player, audio, send }) {
  const { current, playback, controlVotes, votesNeeded } = state;
  const position = usePosition(playback, current?.duration ?? 0, player.clock);
  const voting = state.mode === 'vote';
  const hostControls = !voting && userId === state.hostId;
  const playing = playback.status === 'playing';
  const control = (action, extra) => send({ type: 'control', action, trackId: current.id, ...extra });
  const toggle = () => control(playing ? 'pause' : 'play');
  const skip = () => control('skip');
  const sound = (
    <>
      {audio.phase === 'blocked' ? (
        <button className="primary" onClick={() => player.unlock()}>Turn on sound</button>
      ) : (
        <p className="sync">{syncLabel(audio)}</p>
      )}
      <Volume player={player} />
    </>
  );

  return (
    <section className={playing ? 'now playing' : 'now'} aria-label="Now playing">
      <div className="stage">
        <StripScene className="strip-scene" />
        <Visualizer player={player} playing={playing} />
        <div className="now-title">
          <h2>{current ? current.title : 'Nothing playing'}</h2>
          {current ? (
            <p>{current.artist && `${current.artist}, `}added by {current.addedByName}</p>
          ) : (
            <p>Add a track and it starts for everyone.</p>
          )}
        </div>
      </div>
      {current ? (
        <Road
          trackId={current.id}
          position={position}
          duration={current.duration}
          canSeek={hostControls}
          onSeek={(to) => control('seek', { position: to })}
        >
          {hostControls && (
            <>
              <button className="primary" onClick={toggle}>{playing ? 'Pause' : 'Play'}</button>
              <button onClick={skip}>Skip</button>
            </>
          )}
          {voting && (
            <>
              <VoteButton
                label={playing ? 'Vote to pause' : 'Vote to play'}
                votes={controlVotes.toggle}
                needed={votesNeeded}
                userId={userId}
                onClick={toggle}
              />
              <VoteButton label="Vote to skip" votes={controlVotes.skip} needed={votesNeeded} userId={userId} onClick={skip} />
            </>
          )}
          {sound}
        </Road>
      ) : (
        <>
          <div className="road" style={{ '--done': 0 }}><Car /></div>
          <div className="dash">{sound}</div>
        </>
      )}
      <Effects state={state} userId={userId} send={send} />
    </section>
  );
}
