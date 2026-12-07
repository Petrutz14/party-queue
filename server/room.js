// Playback is scheduled slightly in the future so every client can start on the same instant.
export const TRACK_LEAD_MS = 1500;
export const RESUME_LEAD_MS = 400;

export class RoomError extends Error {}

export class Room {
  constructor({ code, name, mode, hostId, tracks = [], currentTrackId = null, playback }) {
    this.code = code;
    this.name = name;
    this.mode = mode;
    this.hostId = hostId;
    this.tracks = new Map(tracks.map((t) => [t.id, t]));
    this.currentTrackId = currentTrackId;
    this.playback = playback ?? { status: 'idle', startedAt: 0, position: 0 };
    this.members = new Map();
    this.controlVotes = { skip: new Set(), toggle: new Set() };
  }

  get current() {
    return this.tracks.get(this.currentTrackId) ?? null;
  }

  get queue() {
    return [...this.tracks.values()]
      .filter((t) => t.id !== this.currentTrackId)
      .sort((a, b) => b.votes.size - a.votes.size || a.addedAt - b.addedAt);
  }

  get votesNeeded() {
    return Math.floor(this.members.size / 2) + 1;
  }

  endsAt() {
    return this.playback.startedAt + this.current.duration * 1000;
  }

  addMember(id, name) {
    this.members.set(id, { id, name });
  }

  // Returns the finished track's id if the departure tipped a skip vote.
  removeMember(id, now) {
    this.members.delete(id);
    this.controlVotes.skip.delete(id);
    this.controlVotes.toggle.delete(id);
    return this.applyControlVotes(now);
  }

  addTrack(track, now) {
    this.tracks.set(track.id, track);
    if (!this.current) this.advance(now);
  }

  removeTrack(trackId, userId) {
    const track = this.tracks.get(trackId);
    if (!track || trackId === this.currentTrackId) return false;
    if (userId !== this.hostId && userId !== track.addedBy) {
      throw new RoomError('Only the host or whoever added a track can remove it.');
    }
    return this.tracks.delete(trackId);
  }

  toggleVote(trackId, userId) {
    const track = this.tracks.get(trackId);
    if (!track || trackId === this.currentTrackId) return null;
    const voted = !track.votes.delete(userId);
    if (voted) track.votes.add(userId);
    return voted;
  }

  advance(now) {
    const finishedId = this.currentTrackId;
    this.tracks.delete(finishedId);
    const next = this.queue[0];
    this.currentTrackId = next?.id ?? null;
    this.playback = next
      ? { status: 'playing', startedAt: now + TRACK_LEAD_MS, position: 0 }
      : { status: 'idle', startedAt: 0, position: 0 };
    this.controlVotes.skip.clear();
    this.controlVotes.toggle.clear();
    return finishedId;
  }

  pause(now) {
    if (this.playback.status !== 'playing') return;
    const position = Math.min(Math.max(0, (now - this.playback.startedAt) / 1000), this.current.duration);
    this.playback = { status: 'paused', startedAt: 0, position };
    this.controlVotes.toggle.clear();
  }

  resume(now) {
    if (this.playback.status !== 'paused') return;
    this.seek(this.playback.position, now, 'playing');
    this.controlVotes.toggle.clear();
  }

  seek(position, now, status = this.playback.status) {
    const target = Math.min(Math.max(0, position), this.current.duration);
    this.playback = {
      status,
      startedAt: status === 'playing' ? now + RESUME_LEAD_MS - target * 1000 : 0,
      position: target,
    };
  }

  // trackId guards against acting on a track the sender was no longer hearing.
  // Returns the finished track's id when the action skipped it.
  control(userId, { action, trackId, position }, now) {
    if (!this.current || trackId !== this.currentTrackId) return null;
    const { status } = this.playback;
    if ((action === 'play' && status !== 'paused') || (action === 'pause' && status !== 'playing')) return null;

    if (this.mode === 'vote') {
      if (action === 'seek') throw new RoomError('Seeking is off in voting rooms.');
      const votes = this.controlVotes[action === 'skip' ? 'skip' : 'toggle'];
      if (!votes.delete(userId)) votes.add(userId);
      return this.applyControlVotes(now);
    }

    if (userId !== this.hostId) throw new RoomError('Only the host controls playback in this room.');
    if (action === 'skip') return this.advance(now);
    if (action === 'play') this.resume(now);
    if (action === 'pause') this.pause(now);
    if (action === 'seek') this.seek(position, now);
    return null;
  }

  applyControlVotes(now) {
    if (this.members.size === 0) return null;
    if (this.controlVotes.skip.size >= this.votesNeeded) return this.advance(now);
    if (this.controlVotes.toggle.size >= this.votesNeeded) {
      if (this.playback.status === 'playing') this.pause(now);
      else this.resume(now);
    }
    return null;
  }

  snapshot() {
    const view = (t) => t && { ...t, votes: [...t.votes] };
    return {
      code: this.code,
      name: this.name,
      mode: this.mode,
      hostId: this.hostId,
      members: [...this.members.values()],
      current: view(this.current),
      queue: this.queue.map(view),
      playback: this.playback,
      controlVotes: { skip: [...this.controlVotes.skip], toggle: [...this.controlVotes.toggle] },
      votesNeeded: this.votesNeeded,
    };
  }
}
