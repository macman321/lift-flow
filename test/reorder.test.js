import test from 'node:test';
import assert from 'node:assert/strict';
import { clampIndex, countColumns, detectAxis, keyboardIndex, moveItem, targetIndex } from '../src/reorder.js';

const column = (heights, gap = 8, width = 200) => {
  let top = 0;
  return heights.map((height) => {
    const r = { left: 0, top, width, height };
    top += height + gap;
    return r;
  });
};
const grid = (count, columns, size = 100, gap = 10) =>
  Array.from({ length: count }, (_, i) => ({
    left: (i % columns) * (size + gap),
    top: Math.floor(i / columns) * (size + gap),
    width: size,
    height: size,
  }));

test('moveItem moves without mutating', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItem(list, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(list, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 1, 1), list);
  assert.deepEqual(moveItem(list, 0, 99), ['b', 'c', 'd', 'a']);
  assert.deepEqual(moveItem(list, -5, 1), ['b', 'a', 'c', 'd']);
  assert.deepEqual(list, ['a', 'b', 'c', 'd']);
  assert.deepEqual(moveItem([], 0, 1), []);
});

test('moveItem then the reverse move is an undo', () => {
  const list = [1, 2, 3, 4, 5];
  for (let from = 0; from < 5; from++) {
    for (let to = 0; to < 5; to++) {
      assert.deepEqual(moveItem(moveItem(list, from, to), to, from), list);
    }
  }
});

test('clampIndex and keyboardIndex stay in range', () => {
  assert.equal(clampIndex(-1, 3), 0);
  assert.equal(clampIndex(7, 3), 2);
  assert.equal(clampIndex(1.4, 3), 1);
  assert.equal(clampIndex(2, 0), 0);
  assert.equal(keyboardIndex(0, -1, 4), 0);
  assert.equal(keyboardIndex(3, 1, 4), 3);
  assert.equal(keyboardIndex(1, 1, 4), 2);
  assert.equal(keyboardIndex(1, 3, 9), 4);
});

test('detectAxis recognises columns, rows and grids', () => {
  assert.equal(detectAxis(column([40, 40, 40])), 'y');
  assert.equal(
    detectAxis([
      { left: 0, top: 0, width: 50, height: 30 },
      { left: 60, top: 0, width: 50, height: 30 },
      { left: 120, top: 0, width: 50, height: 30 },
    ]),
    'x',
  );
  assert.equal(detectAxis(grid(6, 3)), 'grid');
  assert.equal(detectAxis([]), 'y');
});

test('column: the item moves once its centre passes a neighbour centre', () => {
  const rects = column([40, 40, 40, 40]); // centres 20, 68, 116, 164
  assert.equal(targetIndex(rects, 0, { x: 100, y: 20 }), 0);
  assert.equal(targetIndex(rects, 0, { x: 100, y: 67 }), 0);
  assert.equal(targetIndex(rects, 0, { x: 100, y: 69 }), 1);
  assert.equal(targetIndex(rects, 0, { x: 100, y: 120 }), 2);
  assert.equal(targetIndex(rects, 0, { x: 100, y: 999 }), 3);
  assert.equal(targetIndex(rects, 3, { x: 100, y: -50 }), 0);
  assert.equal(targetIndex(rects, 2, { x: 100, y: 60 }), 1);
});

test('column with mixed heights does not flip back after a swap', () => {
  // A (40 tall) is dragged down past B (100 tall).
  const before = column([40, 100]);
  const point = { x: 100, y: 99 }; // just past B's centre at 98
  assert.equal(targetIndex(before, 0, point), 1);
  // After the swap B sits on top and A's slot is below it.
  const after = column([100, 40]);
  assert.equal(targetIndex(after, 1, point), 1, 'stays put at the same pointer position');
  // It only goes back once the point is above B's new centre (50).
  assert.equal(targetIndex(after, 1, { x: 100, y: 49 }), 0);
});

test('row uses x', () => {
  const rects = [0, 60, 120].map((left) => ({ left, top: 0, width: 50, height: 30 }));
  assert.equal(targetIndex(rects, 0, { x: 90, y: 15 }), 1);
  assert.equal(targetIndex(rects, 2, { x: 10, y: 15 }), 0);
});

test('grid: the nearest slot wins and is stable', () => {
  const rects = grid(6, 3); // centres at 50,160,270 x 50,160
  assert.equal(targetIndex(rects, 0, { x: 50, y: 50 }), 0);
  assert.equal(targetIndex(rects, 0, { x: 150, y: 60 }), 1);
  assert.equal(targetIndex(rects, 0, { x: 260, y: 170 }), 5);
  assert.equal(targetIndex(rects, 4, { x: 40, y: 40 }), 0);
  // Exactly between two slots: stay where you are.
  assert.equal(targetIndex(rects, 0, { x: 105, y: 50 }), 0);
  assert.equal(targetIndex(rects, 1, { x: 105, y: 50 }), 1);
});

test('single item and empty lists', () => {
  assert.equal(targetIndex([{ left: 0, top: 0, width: 10, height: 10 }], 0, { x: 500, y: 500 }), 0);
  assert.equal(targetIndex([], 0, { x: 0, y: 0 }), 0);
});

test('countColumns', () => {
  assert.equal(countColumns(grid(7, 3)), 3);
  assert.equal(countColumns(column([10, 10])), 1);
  assert.equal(countColumns([]), 1);
});
