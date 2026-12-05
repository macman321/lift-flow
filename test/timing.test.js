import test from 'node:test';
import assert from 'node:assert/strict';
import { DURATION, clamp, lerp, staggerDelays } from '../src/timing.js';

test('stagger delays step evenly for short lists', () => {
  assert.deepEqual(staggerDelays(4, { each: 45, duration: 320, maxTotal: 700 }), [0, 45, 90, 135]);
  assert.deepEqual(staggerDelays(1), [0]);
  assert.deepEqual(staggerDelays(0), []);
  assert.deepEqual(staggerDelays(-3), []);
});

test('long lists are squeezed so the whole entry fits in maxTotal', () => {
  for (const count of [10, 25, 100, 1000]) {
    const delays = staggerDelays(count, { each: 45, duration: 320, maxTotal: 700 });
    assert.equal(delays.length, count);
    assert.equal(delays[0], 0);
    const last = delays[count - 1];
    assert.ok(last + 320 <= 700 + 0.01, `${count} items finish by ${last + 320} ms`);
    for (let i = 1; i < count; i++) assert.ok(delays[i] >= delays[i - 1]);
  }
});

test('the cap never produces negative delays', () => {
  assert.deepEqual(staggerDelays(3, { each: 50, duration: 500, maxTotal: 300 }), [0, 0, 0]);
});

test('default timings stay short', () => {
  for (const [name, ms] of Object.entries(DURATION)) {
    assert.ok(ms >= 100 && ms <= 400, `${name} = ${ms} ms`);
  }
  const delays = staggerDelays(8);
  assert.ok(delays[7] + DURATION.enter <= 700);
});

test('clamp and lerp', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(lerp(10, 20, 0.25), 12.5);
});
