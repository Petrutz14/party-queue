import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RESUME_LEAD_MS, Room, RoomError, TRACK_LEAD_MS } from './room.js';

const track = (id, addedAt = 0, addedBy = 'guest') => ({ id, addedAt, addedBy, duration: 100, votes: new Set() });

function setup(mode, memberIds = ['host', 'guest']) {
  const room = new Room({ code: 'ABCDEF', name: 'Test', mode, hostId: 'host' });
  for (const id of memberIds) room.addMember(id, id);
  ['a', 'b', 'c'].forEach((id, i) => room.addTrack(track(id, i), 1000));
  return room;
}
const order = (room) => room.queue.map((t) => t.id);

test('the first track starts by itself, scheduled ahead of time', () => {
  const room = setup('host');
  assert.equal(room.currentTrackId, 'a');
  assert.deepEqual(room.playback, { status: 'playing', startedAt: 1000 + TRACK_LEAD_MS, position: 0 });
  assert.deepEqual(order(room), ['b', 'c']);
});

test('votes reorder the queue, ties keep arrival order, voting twice undoes it', () => {
  const room = setup('host');
  assert.equal(room.toggleVote('c', 'guest'), true);
  assert.deepEqual(order(room), ['c', 'b']);
  room.toggleVote('b', 'host');
  assert.deepEqual(order(room), ['b', 'c']);
  assert.equal(room.toggleVote('b', 'host'), false);
  assert.deepEqual(order(room), ['c', 'b']);
});

test('pause and resume keep the position', () => {
  const room = setup('host');
  const start = room.playback.startedAt;
  room.control('host', { action: 'pause', trackId: 'a' }, start + 30_000);
  assert.equal(room.playback.position, 30);
  room.control('host', { action: 'play', trackId: 'a' }, start + 90_000);
  assert.equal(room.playback.startedAt, start + 90_000 + RESUME_LEAD_MS - 30_000);
});

test('host rooms refuse guest control', () => {
  const room = setup('host');
  assert.throws(() => room.control('guest', { action: 'skip', trackId: 'a' }, 2000), RoomError);
  assert.equal(room.currentTrackId, 'a');
});

test('a repeated skip for the old track does not skip twice', () => {
  const room = setup('host');
  assert.equal(room.control('host', { action: 'skip', trackId: 'a' }, 2000), 'a');
  assert.equal(room.control('host', { action: 'skip', trackId: 'a' }, 2001), null);
  assert.equal(room.currentTrackId, 'b');
});

test('seeking clamps to the track and is off in voting rooms', () => {
  const room = setup('host');
  room.control('host', { action: 'pause', trackId: 'a' }, 3000);
  room.control('host', { action: 'seek', trackId: 'a', position: 999 }, 3000);
  assert.deepEqual(room.playback, { status: 'paused', startedAt: 0, position: 100 });
  assert.throws(() => setup('vote').control('host', { action: 'seek', trackId: 'a', position: 5 }, 3000), RoomError);
});

test('voting rooms need a majority, and the host has one vote like anyone else', () => {
  const room = setup('vote', ['host', 'guest', 'third']);
  room.control('host', { action: 'skip', trackId: 'a' }, 2000);
  assert.equal(room.currentTrackId, 'a');
  room.control('guest', { action: 'skip', trackId: 'a' }, 2000);
  assert.equal(room.currentTrackId, 'b');
  assert.equal(room.controlVotes.skip.size, 0);
});

test('someone leaving can complete a vote', () => {
  const room = setup('vote', ['host', 'guest']);
  room.control('guest', { action: 'pause', trackId: 'a' }, 5000);
  assert.equal(room.playback.status, 'playing');
  room.removeMember('host', 5000);
  assert.equal(room.playback.status, 'paused');
});

test('only the host or the person who added a track can remove it', () => {
  const room = setup('host', ['host', 'guest', 'third']);
  assert.throws(() => room.removeTrack('b', 'third'), RoomError);
  assert.equal(room.removeTrack('b', 'guest'), true);
  assert.equal(room.removeTrack('c', 'host'), true);
  assert.equal(room.removeTrack('a', 'host'), false);
});

test('the room goes idle after the last track', () => {
  const room = setup('host');
  for (let i = 0; i < 3; i++) room.advance(2000);
  assert.equal(room.current, null);
  assert.equal(room.playback.status, 'idle');
});

test('in a host room only the host picks the effect', () => {
  const room = setup('host');
  room.setEffect('host', 'echo');
  assert.equal(room.effect, 'echo');
  assert.throws(() => room.setEffect('guest', 'bass'), RoomError);
  room.setEffect('host', 'nonsense');
  assert.equal(room.effect, 'echo');
});

test('in a voting room an effect needs a majority, also after someone leaves', () => {
  const room = setup('vote', ['a', 'b', 'c', 'd']);
  room.setEffect('a', 'bass');
  room.setEffect('b', 'bass');
  assert.equal(room.effect, 'none');
  room.removeMember('d', 2000);
  assert.equal(room.effect, 'bass');
  assert.equal(room.effectVotes.size, 0);
});

test('each person has one effect vote, and voting twice undoes it', () => {
  const room = setup('vote', ['a', 'b', 'c']);
  room.setEffect('a', 'bass');
  room.setEffect('a', 'echo');
  room.setEffect('b', 'bass');
  assert.equal(room.effect, 'none');
  room.setEffect('b', 'bass');
  assert.deepEqual([...room.effectVotes], [['a', 'echo']]);
});
