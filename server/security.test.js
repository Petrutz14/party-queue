import assert from 'node:assert/strict';
import test from 'node:test';
import { addressOf, isSameOrigin, RateLimit } from './security.js';

test('a rate limit blocks one key until its window ends', () => {
  const limit = new RateLimit(2, 1000);
  assert.equal(limit.take('a', 0), true);
  assert.equal(limit.take('a', 10), true);
  assert.equal(limit.isFull('a', 20), true);
  assert.equal(limit.take('a', 20), false);
  assert.equal(limit.take('b', 20), true);
  assert.equal(limit.take('a', 1000), true);
});

test('expired counts are forgotten', () => {
  const limit = new RateLimit(1, 1000);
  limit.take('old', 0);
  limit.take('new', 900);
  limit.sweep(1000);
  assert.deepEqual([...limit.counts.keys()], ['new']);
});

test('only pages from this server may open a socket', () => {
  assert.equal(isSameOrigin('http://192.168.1.5:3000', '192.168.1.5:3000'), true);
  assert.equal(isSameOrigin('https://evil.example', '192.168.1.5:3000'), false);
  assert.equal(isSameOrigin('http://192.168.1.5:4000', '192.168.1.5:3000'), false);
  assert.equal(isSameOrigin('null', '192.168.1.5:3000'), false);
});

test('a forwarded address is ignored unless a proxy is trusted', () => {
  const req = { headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, socket: { remoteAddress: '10.0.0.1' } };
  assert.equal(addressOf(req), '10.0.0.1');
  process.env.TRUST_PROXY = '1';
  assert.equal(addressOf(req), '2.2.2.2');
  delete process.env.TRUST_PROXY;
});
