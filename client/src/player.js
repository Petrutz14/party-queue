import { token } from './api.js';
import { EFFECTS } from './effects.js';

const TICK_MS = 1000;
const START_MARGIN_S = 0.05;
const DRIFT_RESTART_S = 0.04;
const DRIFT_CORRECT_S = 0.015;
const DRIFT_SETTLED_S = 0.005;
const MAX_RATE_CHANGE = 0.01;
const EFFECT_FADE_S = 0.05;

// Plays decoded buffers so that every client outputs the same sample at the same server time.
export class SyncPlayer {
  constructor(clock) {
    this.clock = clock;
    this.ctx = new AudioContext();
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    // Ahead of the volume control, so the visualizer keeps moving when someone turns theirs down.
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.analyser.connect(this.gain);
    this.bus = this.ctx.createGain();
    this.effect = null;
    this.setEffect('none');
    this.buffers = new Map();
    this.playback = null;
    this.source = null;
    this.anchor = null;
    this.drift = null;
    this.onChange = () => {};
    this.ctx.onstatechange = () => {
      this.stop();
      this.tick();
    };
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  unlock() {
    return this.ctx.resume();
  }

  setVolume(volume) {
    // Squared, because loudness is perceived roughly logarithmically.
    this.gain.gain.setTargetAtTime(volume ** 2, this.ctx.currentTime, 0.02);
  }

  // Crossfades to the new effect, because swapping it outright makes a click.
  setEffect(id) {
    if (this.effect?.id === id) return;
    const previous = this.effect;
    const { input, output } = EFFECTS.find((e) => e.id === id).build(this.ctx);
    const level = new GainNode(this.ctx, { gain: previous ? 0 : 1 });
    this.bus.connect(input);
    output.connect(level).connect(this.analyser);
    this.effect = { id, input, level };
    if (!previous) return;
    level.gain.setTargetAtTime(1, this.ctx.currentTime, EFFECT_FADE_S);
    previous.level.gain.setTargetAtTime(0, this.ctx.currentTime, EFFECT_FADE_S);
    setTimeout(() => {
      this.bus.disconnect(previous.input);
      previous.level.disconnect();
    }, EFFECT_FADE_S * 10_000);
  }

  update({ code, current, queue, playback, effect }) {
    this.setEffect(effect);
    const next = { ...playback, trackId: current?.id ?? null };
    const previous = this.playback;

    const wanted = [current?.id, queue[0]?.id].filter(Boolean);
    for (const id of this.buffers.keys()) if (!wanted.includes(id)) this.buffers.delete(id);
    wanted.forEach((id) => this.load(code, id));

    const unchanged =
      previous?.trackId === next.trackId &&
      previous.status === next.status &&
      previous.startedAt === next.startedAt;
    if (unchanged) return;
    this.playback = next;
    this.stop();
    this.tick();
  }

  load(code, id) {
    if (this.buffers.has(id)) return;
    const entry = { buffer: null, failed: false };
    this.buffers.set(id, entry);
    fetch(`/api/rooms/${code}/tracks/${id}/audio`, { headers: { 'X-User-Token': token } })
      .then((res) => {
        if (!res.ok) throw new Error(`Audio request failed: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((data) => this.ctx.decodeAudioData(data))
      .then((buffer) => {
        entry.buffer = buffer;
      })
      .catch((err) => {
        console.error(err);
        entry.failed = true;
      })
      .then(() => this.tick());
  }

  // Forget failed downloads so the next state update tries them again.
  retryFailed() {
    for (const [id, entry] of this.buffers) if (entry.failed) this.buffers.delete(id);
  }

  // AudioContext time whose sample is heard at `serverTime`, including output latency.
  contextTimeAt(serverTime) {
    const local = this.clock.toLocal(serverTime);
    const stamp = this.ctx.getOutputTimestamp?.();
    if (stamp?.performanceTime > 0 && stamp.contextTime > 0) {
      return stamp.contextTime + (local - stamp.performanceTime) / 1000;
    }
    return this.ctx.currentTime - (this.ctx.outputLatency || 0) + (local - performance.now()) / 1000;
  }

  start(buffer) {
    const zero = this.contextTimeAt(this.playback.startedAt);
    const when = Math.max(zero, this.ctx.currentTime + START_MARGIN_S);
    const position = when - zero;
    if (position >= buffer.duration) return;
    this.source = this.ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.connect(this.bus);
    this.source.start(when, position);
    this.anchor = { time: when, position, rate: 1 };
  }

  stop() {
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
    this.drift = null;
  }

  correctDrift(buffer) {
    const time = this.ctx.currentTime;
    const actual = this.anchor.position + (time - this.anchor.time) * this.anchor.rate;
    const drift = actual - (time - this.contextTimeAt(this.playback.startedAt));
    const size = Math.abs(drift);

    if (size > DRIFT_RESTART_S) {
      this.stop();
      this.start(buffer);
      return;
    }
    if (time <= this.anchor.time) return;
    this.drift = drift;

    const correcting = this.anchor.rate !== 1;
    const rate =
      size > (correcting ? DRIFT_SETTLED_S : DRIFT_CORRECT_S)
        ? 1 - Math.max(-MAX_RATE_CHANGE, Math.min(MAX_RATE_CHANGE, drift / 2))
        : 1;
    if (rate !== this.anchor.rate) {
      this.source.playbackRate.setValueAtTime(rate, time);
      this.anchor = { time, position: actual, rate };
    }
  }

  tick() {
    const entry = this.buffers.get(this.playback?.trackId);
    let phase = 'ready';
    if (this.ctx.state !== 'running') phase = 'blocked';
    else if (!entry) phase = 'idle';
    else if (entry.failed) phase = 'failed';
    else if (!entry.buffer || !this.clock.synced) phase = 'loading';
    else if (this.playback.status === 'playing') {
      if (this.source) this.correctDrift(entry.buffer);
      else this.start(entry.buffer);
    }
    this.onChange({ phase, drift: this.drift, rtt: this.clock.best?.rtt ?? null });
  }

  destroy() {
    clearInterval(this.timer);
    this.onChange = () => {};
    this.ctx.onstatechange = null;
    this.stop();
    this.playback = null;
    this.ctx.close();
  }
}
