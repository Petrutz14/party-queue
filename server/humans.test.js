import assert from 'node:assert/strict';
import test from 'node:test';
import { newChallenge, redeemChallenge, useToken } from './humans.js';

test('a challenge asks for proof of work and a browser check', async () => {
  const { challenges, token } = await newChallenge();
  assert.deepEqual(new Set(challenges.map((c) => c.protocol)), new Set(['hashwx', 'instrumentation']));
  assert.equal(typeof token, 'string');
});

test('answers without the work, forged challenges and made-up tokens are refused', async () => {
  const { token, challenges } = await newChallenge();
  const guess = challenges.map(() => ({ nonce: 1 }));
  assert.equal((await redeemChallenge({ token, solutions: guess }, {})).success, false);
  assert.equal((await redeemChallenge({ token: 'a.b.c', solutions: [] }, {})).success, false);
  assert.equal((await redeemChallenge(undefined, {})).success, false);
  assert.equal(useToken('abc:def'), false);
  assert.equal(useToken('abc'), false);
  assert.equal(useToken({}), false);
});
