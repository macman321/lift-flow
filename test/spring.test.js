import test from 'node:test';
import assert from 'node:assert/strict';
import { spring, SPRING_PRESETS } from '../src/spring.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('starts at from and ends exactly at to', () => {
  const s = spring({ from: 10, to: 50 });
  assert.equal(s.value(0), 10);
  assert.equal(s.value(s.duration), 50);
  assert.equal(s.value(s.duration + 5000), 50);
});

test('default spring settles within the short-motion budget', () => {
  for (const [name, preset] of Object.entries(SPRING_PRESETS)) {
    const s = spring(preset);
    assert.ok(s.duration >= 100 && s.duration <= 450, `${name} settles in ${s.duration} ms`);
  }
});

test('underdamped spring overshoots, then stays within restDelta after duration', () => {
  const s = spring({ stiffness: 380, damping: 26, restDelta: 0.002 });
  let peak = 0;
  for (let ms = 0; ms <= s.duration; ms += 2) peak = Math.max(peak, s.progress(ms));
  assert.ok(peak > 1.01, `expected overshoot, peak ${peak}`);
  assert.ok(peak < 1.2, `overshoot stays small, peak ${peak}`);
  for (let ms = s.duration; ms < s.duration + 500; ms += 3) {
    assert.ok(Math.abs(1 - s.progress(ms)) <= 0.002 + 1e-9);
  }
});

test('critically damped and overdamped springs never overshoot', () => {
  const k = 400;
  const critical = 2 * Math.sqrt(k);
  for (const damping of [critical, critical * 1.5, critical * 3]) {
    const s = spring({ stiffness: k, damping });
    let last = 0;
    for (let ms = 0; ms <= 2000; ms += 5) {
      const p = s.progress(ms);
      assert.ok(p <= 1 + 1e-9, `no overshoot at ${ms} ms (damping ${damping})`);
      assert.ok(p >= last - 1e-9, 'monotonic');
      last = p;
    }
  }
});

test('matches the analytic solution for a critically damped spring', () => {
  const s = spring({ stiffness: 100, damping: 20, mass: 1 }); // w0 = 10, zeta = 1
  const t = 0.1;
  const expected = 1 - Math.exp(-10 * t) * (1 + 10 * t);
  assert.ok(near(s.progress(100), expected, 1e-9));
});

test('satisfies the spring equation of motion numerically', () => {
  // m x'' + c x' + k (x - 1) = 0, checked with central differences.
  for (const cfg of [
    { stiffness: 380, damping: 26, mass: 1 },
    { stiffness: 200, damping: 40, mass: 1.5 },
    { stiffness: 90, damping: 30, mass: 1 },
  ]) {
    const s = spring(cfg);
    const h = 0.01; // ms
    for (const ms of [20, 60, 150]) {
      const x = s.progress(ms);
      const dx = (s.progress(ms + h) - s.progress(ms - h)) / (2 * h / 1000);
      const ddx = (s.progress(ms + h) - 2 * x + s.progress(ms - h)) / Math.pow(h / 1000, 2);
      const residual = cfg.mass * ddx + cfg.damping * dx + cfg.stiffness * (x - 1);
      assert.ok(Math.abs(residual) < 0.05 * cfg.stiffness, `residual ${residual} at ${ms} ms`);
    }
  }
});

test('initial velocity is respected', () => {
  const s = spring({ stiffness: 300, damping: 30, velocity: 2, from: 0, to: 1 });
  const slope = (s.progress(0.01) - s.progress(0)) / 0.00001;
  assert.ok(near(slope, 2, 0.02), `slope ${slope}`);
});

test('stiffer springs settle sooner; heavier springs settle later', () => {
  assert.ok(spring({ stiffness: 600, damping: 40 }).duration < spring({ stiffness: 150, damping: 20 }).duration);
  assert.ok(spring({ mass: 3 }).duration > spring({ mass: 1 }).duration);
});

test('samples and easing describe the same curve', () => {
  const s = spring();
  const samples = s.samples(12);
  assert.equal(samples.length, 12);
  assert.equal(samples[0], 0);
  assert.equal(samples[11], 1);
  const easing = s.easing(12);
  assert.match(easing, /^linear\(0, .*, 1\)$/);
  assert.equal(easing.split(',').length, 12);
});

test('zero distance and bad input', () => {
  assert.equal(spring({ from: 5, to: 5 }).value(100), 5);
  assert.throws(() => spring({ stiffness: 0 }), RangeError);
  assert.throws(() => spring({ mass: -1 }), RangeError);
  assert.equal(spring({ damping: 0 }).duration, 3000);
});
