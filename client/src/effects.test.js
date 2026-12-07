import assert from 'node:assert/strict';
import test from 'node:test';
import { EFFECTS as SERVER_EFFECTS } from '../../server/room.js';
import { EFFECTS } from './effects.js';

test('the client can play every effect the server allows', () => {
  assert.deepEqual(EFFECTS.map((e) => e.id), SERVER_EFFECTS);
});
