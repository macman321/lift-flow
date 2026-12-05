/** Shared timings and tiny maths helpers. Pure: safe to import without a DOM. */

/** Durations in milliseconds. Nothing here is longer than 400 ms. */
export const DURATION = {
  /** A tick, a toggle, something leaving. */
  quick: 160,
  /** Neighbours sliding out of the way, a toast arriving. */
  flow: 220,
  /** A chart or a number moving to its new value. */
  morph: 360,
  /** One element of a staggered entry. */
  enter: 320,
};

/** Smooth ease-out used for anything that flows into place. */
export const EASE_OUT = 'cubic-bezier(.2, .8, .2, 1)';
/** Fallback for the drop spring where CSS `linear()` easing is not supported. */
export const EASE_SPRING_FALLBACK = 'cubic-bezier(.34, 1.56, .64, 1)';

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeInOutCubic = (t) => {
  const k = clamp(t, 0, 1);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};

/**
 * Delays (ms) for a staggered entry. Items start `each` ms apart, but the gap
 * shrinks for long lists so the whole entry (last delay + duration) never takes
 * longer than `maxTotal`.
 *
 * @param {number} count
 * @param {{ each?: number, duration?: number, maxTotal?: number }} [options]
 * @returns {number[]}
 */
export function staggerDelays(count, { each = 45, duration = DURATION.enter, maxTotal = 700 } = {}) {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  if (n === 1) return [0];
  const room = Math.max(0, maxTotal - duration);
  const step = Math.max(0, Math.min(each, room / (n - 1)));
  return Array.from({ length: n }, (_, i) => Math.round(i * step * 100) / 100);
}
