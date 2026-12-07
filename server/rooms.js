import { randomInt } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as db from './db.js';
import { Room, RoomError } from './room.js';

export const UPLOAD_DIR = fileURLToPath(new URL('../uploads/', import.meta.url));
mkdirSync(UPLOAD_DIR, { recursive: true });

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMPTY_ROOM_GRACE_MS = 10_000;
const MAX_TRACKS = 100;
const ROOM_EXPIRY_HOURS = 24;

// Wall-clock epoch, but monotonic: OS clock adjustments can't make playback jump.
export const serverNow = () => performance.timeOrigin + performance.now();

const sessions = new Map();

const trackPath = (id) => path.join(UPLOAD_DIR, id);
const removeFile = (id) =>
  rm(trackPath(id), { force: true }).catch((err) => console.error('Could not delete audio file:', err.message));

// Wraps a Room with its sockets, end-of-track timer and ordered database writes.
class Session {
  constructor(room) {
    this.room = room;
    this.sockets = new Map();
    this.writes = Promise.resolve();
    this.endTimer = null;
    this.emptyTimer = null;
    this.closed = false;
    this.pendingTracks = 0;
    // A crash or failed write can leave tracks queued with nothing playing.
    if (!room.current && (room.queue.length > 0 || room.currentTrackId)) {
      this.playbackChanged(room.advance(serverNow()));
    } else this.scheduleEnd();
    this.pauseIfStillEmpty();
  }

  write(operation) {
    this.writes = this.writes.then(operation).catch((err) => console.error('Database write failed:', err.message));
  }

  scheduleEnd() {
    clearTimeout(this.endTimer);
    if (this.room.playback.status !== 'playing') return;
    this.endTimer = setTimeout(() => {
      this.playbackChanged(this.room.advance(serverNow()));
      this.broadcast();
    }, Math.max(0, this.room.endsAt() - serverNow()));
  }

  playbackChanged(finishedTrackId = null) {
    this.scheduleEnd();
    const { code, currentTrackId, playback } = this.room;
    this.write(() => db.savePlayback(code, currentTrackId, playback, finishedTrackId));
    if (finishedTrackId) removeFile(finishedTrackId);
  }

  pauseIfStillEmpty() {
    clearTimeout(this.emptyTimer);
    this.emptyTimer = setTimeout(() => {
      if (this.closed || this.room.members.size > 0 || this.room.playback.status !== 'playing') return;
      this.room.pause(serverNow());
      this.playbackChanged();
    }, EMPTY_ROOM_GRACE_MS);
  }

  join(socket, userId, name) {
    this.sockets.set(socket, userId);
    this.room.addMember(userId, name);
    this.broadcast();
  }

  leave(socket) {
    const userId = this.sockets.get(socket);
    this.sockets.delete(socket);
    if (this.closed || [...this.sockets.values()].includes(userId)) return;
    const before = this.room.playback;
    const finishedId = this.room.removeMember(userId, serverNow());
    if (this.room.playback !== before) this.playbackChanged(finishedId);
    if (this.room.members.size === 0) {
      this.write(() => db.touchRooms([this.room.code]));
      this.pauseIfStillEmpty();
    }
    this.broadcast();
  }

  checkSpace() {
    if (this.room.tracks.size + this.pendingTracks >= MAX_TRACKS) {
      throw new RoomError('The queue is full. Wait for a few songs to finish.');
    }
  }

  async addTrack(track) {
    this.checkSpace();
    this.pendingTracks += 1;
    try {
      await db.insertTrack(this.room.code, track);
    } catch (err) {
      // The insert fails if the room's row was deleted first.
      if (!this.closed) throw err;
    } finally {
      this.pendingTracks -= 1;
    }
    if (this.closed) throw new RoomError('The room closed before the upload finished.');
    const before = this.room.playback;
    this.room.addTrack(track, serverNow());
    if (this.room.playback !== before) this.playbackChanged();
    this.broadcast();
  }

  removeTrack(trackId, userId) {
    if (!this.room.removeTrack(trackId, userId)) return;
    this.write(() => db.deleteTrack(trackId));
    removeFile(trackId);
    this.broadcast();
  }

  vote(trackId, userId) {
    const voted = this.room.toggleVote(trackId, userId);
    if (voted === null) return;
    this.write(() => db.setVote(trackId, userId, voted));
    this.broadcast();
  }

  control(userId, command) {
    const before = this.room.playback;
    const finishedId = this.room.control(userId, command, serverNow());
    if (this.room.playback !== before) this.playbackChanged(finishedId);
    this.broadcast();
  }

  close() {
    this.closed = true;
    clearTimeout(this.endTimer);
    clearTimeout(this.emptyTimer);
    this.write(() => db.deleteRoom(this.room.code));
    // Stay registered until the row is gone, or a reconnecting guest would load the room again.
    this.writes.then(() => sessions.delete(this.room.code));
    for (const id of this.room.tracks.keys()) removeFile(id);
    for (const socket of this.sockets.keys()) {
      socket.send(JSON.stringify({ type: 'closed', message: 'The host closed this room.' }));
      socket.close();
    }
  }

  broadcast() {
    const message = JSON.stringify({ type: 'state', state: this.room.snapshot() });
    for (const socket of this.sockets.keys()) socket.send(message);
  }
}

export async function createRoom({ name, mode, hostId }) {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    if (await db.insertRoom({ code, name, mode, hostId })) return code;
  }
}

export function getSession(code) {
  if (!sessions.has(code)) {
    const loading = db.loadRoom(code).then((data) => data && new Session(new Room(data)));
    sessions.set(code, loading);
    loading.then(
      (session) => session ?? sessions.delete(code),
      () => sessions.delete(code),
    );
  }
  return sessions.get(code);
}

// Run regularly: occupied rooms are marked active, so a crash can't make them look abandoned.
export async function closeAbandonedRooms() {
  const loaded = await Promise.all([...sessions.values()].map((s) => s.catch(() => null)));
  await db.touchRooms(loaded.filter((s) => s?.room.members.size > 0).map((s) => s.room.code));
  for (const code of await db.findExpiredRooms(ROOM_EXPIRY_HOURS)) {
    const session = await getSession(code);
    if (session && !session.closed && session.room.members.size === 0) session.close();
  }
}
