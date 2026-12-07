import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClockSync } from './clock.js';

test('the fastest round trip sets the offset, so delayed replies are ignored', () => {
  const clock = new ClockSync();
  clock.addSample(100, 5110, 120);
  assert.equal(clock.best.offset, 5000);
  clock.addSample(200, 5390, 400);
  assert.equal(clock.best.offset, 5000);
  assert.equal(clock.toLocal(6000), 1000);
});

test('samples from before a clock jump are dropped', () => {
  const clock = new ClockSync();
  clock.addSample(100, 5102, 104);
  clock.addSample(200, 65210, 220);
  assert.equal(clock.best.offset, 65000);
});
