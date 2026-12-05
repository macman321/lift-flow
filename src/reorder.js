/** Reorder logic for sortable(). Pure: no DOM, works on plain numbers. */

/**
 * Return a copy of `list` with the item at `from` moved to `to`.
 * Handy for applying an `onSort` event to your own data.
 */
export function moveItem(list, from, to) {
  const copy = Array.from(list);
  const n = copy.length;
  if (n === 0) return copy;
  const a = clampIndex(from, n);
  const b = clampIndex(to, n);
  if (a === b) return copy;
  const [item] = copy.splice(a, 1);
  copy.splice(b, 0, item);
  return copy;
}

/** Keep an index inside 0 .. length - 1. */
export function clampIndex(index, length) {
  if (length <= 0) return 0;
  const i = Math.round(Number(index) || 0);
  return Math.min(length - 1, Math.max(0, i));
}

const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/**
 * Work out how a set of item rectangles is laid out.
 * 'y' = one column, 'x' = one row, 'grid' = anything that wraps.
 * @param {{left:number, top:number, width:number, height:number}[]} rects
 * @returns {'x'|'y'|'grid'}
 */
export function detectAxis(rects) {
  if (rects.length < 2) return 'y';
  let stacked = true;
  let inline = true;
  for (let i = 1; i < rects.length; i++) {
    const prev = rects[i - 1];
    const cur = rects[i];
    // Stacked: each item starts at or below the bottom of the one before.
    if (cur.top < prev.top + prev.height - 1) stacked = false;
    // Inline: each item starts at or after the right edge of the one before.
    if (cur.left < prev.left + prev.width - 1) inline = false;
  }
  if (stacked) return 'y';
  if (inline) return 'x';
  return 'grid';
}

/**
 * Where should the dragged item go?
 *
 * `rects` are the resting rectangles of every item in DOM order, including the
 * slot of the dragged item at `current`. `point` is the centre of the dragged
 * item as it follows the pointer.
 *
 * In a single row or column the answer is "how many other items have their
 * centre before the point". That rule is stable for items of different sizes:
 * after a swap the neighbour's centre moves away from the point, so the two
 * never flip back and forth. In a wrapping grid the nearest slot wins.
 *
 * @returns {number} target index (may equal `current`)
 */
export function targetIndex(rects, current, point, axis = detectAxis(rects)) {
  const n = rects.length;
  if (n < 2) return clampIndex(current, n);
  if (axis === 'x' || axis === 'y') {
    let before = 0;
    for (let i = 0; i < n; i++) {
      if (i === current) continue;
      const c = centre(rects[i]);
      if ((axis === 'y' ? c.y : c.x) < (axis === 'y' ? point.y : point.x)) before++;
    }
    return before;
  }
  let best = current;
  let bestDistance = Infinity;
  for (let i = 0; i < n; i++) {
    const c = centre(rects[i]);
    // A small bias towards the current slot stops flicker on exact ties.
    const d = Math.hypot(c.x - point.x, c.y - point.y) - (i === current ? 0.5 : 0);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  return best;
}

/**
 * Next index for a keyboard move. `step` is -1 or +1 for the previous or next
 * item. In a grid, `step` can also be minus or plus the number of columns.
 */
export function keyboardIndex(current, step, length) {
  return clampIndex(current + step, length);
}

/** Count the columns of a grid from its item rectangles (items sharing the first row). */
export function countColumns(rects) {
  if (rects.length === 0) return 1;
  const firstTop = rects[0].top;
  let columns = 0;
  for (const r of rects) {
    if (Math.abs(r.top - firstTop) < 2) columns++;
    else break;
  }
  return Math.max(1, columns);
}
