import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignBars,
  alignLines,
  barLayout,
  isMonotonicX,
  linePath,
  mergeParams,
  mixBars,
  mixPoints,
  normalisePoints,
  paramsOf,
  resample,
  sampler,
} from '../src/paths.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('normalisePoints accepts pairs and objects', () => {
  assert.deepEqual(normalisePoints([[0, 1], { x: 2, y: 3 }]), [
    { x: 0, y: 1 },
    { x: 2, y: 3 },
  ]);
  assert.deepEqual(normalisePoints(null), []);
});

test('sampler interpolates linearly and holds the ends', () => {
  const f = sampler([
    { x: 0, y: 0 },
    { x: 10, y: 100 },
    { x: 20, y: 0 },
  ]);
  assert.equal(f(5), 50);
  assert.equal(f(15), 50);
  assert.equal(f(10), 100);
  assert.equal(f(-5), 0);
  assert.equal(f(99), 0);
});

test('smooth sampler passes through the points and never overshoots', () => {
  const pts = [
    { x: 0, y: 10 },
    { x: 10, y: 10 },
    { x: 20, y: 80 },
    { x: 30, y: 80 },
    { x: 40, y: 0 },
  ];
  const f = sampler(pts, 'smooth');
  for (const p of pts) assert.ok(near(f(p.x), p.y, 1e-9));
  for (let x = 0; x <= 40; x += 0.25) {
    const y = f(x);
    assert.ok(y >= -1e-9 && y <= 80 + 1e-9, `y(${x}) = ${y} stays inside the data range`);
  }
});

test('resampling 7 points to 4 and 4 points to 7 keeps the end points', () => {
  const seven = Array.from({ length: 7 }, (_, i) => ({ x: i * 50, y: [5, 9, 3, 8, 2, 7, 4][i] }));
  const four = Array.from({ length: 4 }, (_, i) => ({ x: i * 100, y: [1, 6, 2, 9][i] }));
  const down = resample(seven, paramsOf(four));
  assert.equal(down.length, 4);
  assert.deepEqual(down[0], seven[0]);
  assert.deepEqual(down[3], seven[6]);
  assert.equal(down[1].x, 100);
  assert.equal(down[1].y, 3); // x = 100 is exactly the third of the seven points
  const up = resample(four, paramsOf(seven));
  assert.equal(up.length, 7);
  assert.equal(up[1].x, 50);
  assert.equal(up[1].y, 3.5); // halfway between 1 and 6
});

test('alignLines gives both lines the same length for any point counts', () => {
  for (const [a, b] of [
    [7, 4],
    [4, 7],
    [2, 13],
    [1, 5],
    [5, 1],
    [30, 31],
  ]) {
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ x: n === 1 ? 0 : (i / (n - 1)) * 300, y: (i * 37) % 50 }));
    const { from, to } = alignLines(mk(a), mk(b));
    assert.equal(from.length, to.length, `${a} -> ${b}`);
    assert.ok(from.length >= Math.max(a, b));
  }
});

test('a linear morph is exact at both ends', () => {
  const a = [
    [0, 10],
    [100, 40],
    [200, 20],
    [300, 60],
  ];
  const b = [
    [0, 50],
    [50, 10],
    [100, 30],
    [150, 5],
    [200, 45],
    [250, 15],
    [300, 25],
  ];
  const { from, to } = alignLines(a, b);
  const fa = sampler(normalisePoints(a));
  const fb = sampler(normalisePoints(b));
  // Every aligned point lies on its original line, and every original point survives.
  for (const p of from) assert.ok(near(p.y, fa(p.x), 1e-9));
  for (const p of to) assert.ok(near(p.y, fb(p.x), 1e-9));
  for (const [x, y] of a) assert.ok(from.some((p) => near(p.x, x, 1e-6) && near(p.y, y, 1e-6)));
  for (const [x, y] of b) assert.ok(to.some((p) => near(p.x, x, 1e-6) && near(p.y, y, 1e-6)));
  assert.deepEqual(mixPoints(from, to, 0), from);
  assert.deepEqual(mixPoints(from, to, 1), to);
  const mid = mixPoints(from, to, 0.5);
  assert.ok(near(mid[0].y, 30));
});

test('lines over different x ranges still align (ends travel)', () => {
  const { from, to } = alignLines(
    [
      [0, 0],
      [100, 10],
    ],
    [
      [50, 5],
      [150, 5],
      [250, 5],
    ],
  );
  assert.equal(from.length, to.length);
  assert.equal(from[0].x, 0);
  assert.equal(to[0].x, 50);
  assert.equal(to[to.length - 1].x, 250);
});

test('free-form paths (x not increasing) are resampled along their length', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  assert.equal(isMonotonicX(square), false);
  paramsOf(square).forEach((u, i) => assert.ok(near(u, i / 3)));
  const pts = resample(square, [0, 0.5, 1]);
  assert.ok(near(pts[1].x, 10) && near(pts[1].y, 5));
  assert.ok(near(pts[2].x, 0) && near(pts[2].y, 10));
});

test('mergeParams sorts, removes duplicates and always includes the ends', () => {
  assert.deepEqual(mergeParams([0.5, 0.25], [0.5, 0.75]), [0, 0.25, 0.5, 0.75, 1]);
});

test('linePath writes straight and smooth paths', () => {
  assert.equal(
    linePath([
      [0, 10],
      [50, 20.126],
      [100, 0],
    ]),
    'M0,10 L50,20.13 L100,0',
  );
  const smooth = linePath(
    [
      [0, 10],
      [50, 20],
      [100, 0],
    ],
    { curve: 'smooth' },
  );
  assert.match(smooth, /^M0,10 C[\d.,\- ]+ 50,20 C[\d.,\- ]+ 100,0$/);
  assert.equal(linePath([]), '');
  assert.equal(
    linePath(
      [
        [0, 10],
        [100, 0],
      ],
      { baseline: 40 },
    ),
    'M0,10 L100,0 L100,40 L0,40 Z',
  );
});

test('barLayout fills the unit box', () => {
  const bars = barLayout([5, 10, 0], { gap: 0.5 });
  assert.equal(bars.length, 3);
  assert.ok(near(bars[0].w, 1 / 6));
  assert.ok(near(bars[0].x, 1 / 12));
  assert.deepEqual(
    bars.map((b) => b.h),
    [0.5, 1, 0],
  );
  assert.deepEqual(barLayout([]), []);
  assert.equal(barLayout([50], { max: 200 })[0].h, 0.25);
  assert.equal(barLayout([500], { max: 200 })[0].h, 1);
  assert.equal(barLayout([0, 0])[0].h, 0);
});

test('alignBars pairs bars when the count changes', () => {
  const four = barLayout([1, 2, 3, 4]);
  const seven = barLayout([1, 2, 3, 4, 5, 6, 7]);
  const grow = alignBars(four, seven);
  assert.equal(grow.from.length, 7);
  assert.equal(grow.from[5].h, 0); // new bars rise from nothing
  assert.equal(grow.from[5].x, seven[5].x);
  const shrink = alignBars(seven, four);
  assert.equal(shrink.to.length, 7);
  assert.deepEqual(shrink.to[6], { x: 1, w: 0, h: 0 }); // extra bars sink away
  assert.deepEqual(mixBars(shrink.from, shrink.to, 0), shrink.from);
  assert.deepEqual(mixBars(shrink.from, shrink.to, 1), shrink.to);
});
