/**
 * Geometry for chart morphing. Pure: no DOM.
 *
 * The trick that lets a line morph between datasets of different lengths is to
 * resample both lines at one shared set of positions, so every point has a
 * partner to travel to.
 */

import { lerp } from './timing.js';

const round = (n) => Math.round(n * 100) / 100;

/** Accept `[x, y]` pairs or `{ x, y }` objects and return `{ x, y }` objects. */
export function normalisePoints(points) {
  if (!points) return [];
  return Array.from(points, (p) => (Array.isArray(p) ? { x: +p[0], y: +p[1] } : { x: +p.x, y: +p.y }));
}

/** True when x strictly increases, i.e. the line is a chart series y = f(x). */
export function isMonotonicX(points) {
  for (let i = 1; i < points.length; i++) {
    if (!(points[i].x > points[i - 1].x)) return false;
  }
  return true;
}

/**
 * Tangents for a monotone cubic curve (Fritsch-Carlson). The curve passes
 * through every point and never overshoots between two points, so a smooth
 * chart line cannot dip below zero when the data does not.
 */
export function monotoneTangents(points) {
  const n = points.length;
  if (n < 2) return new Array(n).fill(0);
  const slope = [];
  for (let i = 0; i < n - 1; i++) {
    slope.push((points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x));
  }
  const m = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      m[i] = k * a * slope[i];
      m[i + 1] = k * b * slope[i];
    }
  }
  return m;
}

/**
 * Build a function y = f(x) for a series with increasing x.
 * Outside the data it holds the first or last value.
 * @param {{x:number,y:number}[]} points
 * @param {'linear'|'smooth'} [curve]
 */
export function sampler(points, curve = 'linear') {
  const n = points.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => points[0].y;
  const tangents = curve === 'smooth' ? monotoneTangents(points) : null;
  return (x) => {
    if (x <= points[0].x) return points[0].y;
    if (x >= points[n - 1].x) return points[n - 1].y;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].x <= x) lo = mid;
      else hi = mid;
    }
    const a = points[lo];
    const b = points[hi];
    const h = b.x - a.x;
    const t = (x - a.x) / h;
    if (!tangents) return a.y + (b.y - a.y) * t;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * a.y +
      (t3 - 2 * t2 + t) * h * tangents[lo] +
      (-2 * t3 + 3 * t2) * b.y +
      (t3 - t2) * h * tangents[hi]
    );
  };
}

/** Positions of each point along the line, from 0 to 1 (by x, or by length for free-form paths). */
export function paramsOf(points) {
  const n = points.length;
  if (n === 0) return [];
  if (n === 1) return [0];
  if (isMonotonicX(points)) {
    const x0 = points[0].x;
    const span = points[n - 1].x - x0;
    return points.map((p) => (p.x - x0) / span);
  }
  const lengths = [0];
  for (let i = 1; i < n; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = lengths[n - 1] || 1;
  return lengths.map((l) => l / total);
}

/** Merge position lists into one sorted list without near-duplicates. */
export function mergeParams(...lists) {
  const all = lists.flat().concat([0, 1]).sort((a, b) => a - b);
  const out = [];
  for (const u of all) {
    if (out.length === 0 || u - out[out.length - 1] > 1e-6) out.push(u);
  }
  return out;
}

/**
 * Resample a line at the given positions (each 0 to 1 along the line).
 * A line with one point becomes that point repeated; an empty line stays empty.
 */
export function resample(points, params, curve = 'linear') {
  const n = points.length;
  if (n === 0) return [];
  if (n === 1) return params.map(() => ({ x: points[0].x, y: points[0].y }));
  if (isMonotonicX(points)) {
    const f = sampler(points, curve);
    const x0 = points[0].x;
    const span = points[n - 1].x - x0;
    return params.map((u) => {
      const x = x0 + span * u;
      return { x, y: f(x) };
    });
  }
  const own = paramsOf(points);
  return params.map((u) => {
    let i = 1;
    while (i < n - 1 && own[i] < u) i++;
    const a = points[i - 1];
    const b = points[i];
    const seg = own[i] - own[i - 1];
    const t = seg === 0 ? 0 : Math.min(1, Math.max(0, (u - own[i - 1]) / seg));
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
  });
}

/**
 * Prepare a morph between two lines that may have different numbers of points.
 * Returns two lists of the same length; tween between them with `mixPoints`.
 *
 * With straight segments the shared positions are the union of both lines'
 * own points, so the first and last frames match the real lines exactly.
 * Smooth curves get extra evenly spaced samples so the in-between frames stay
 * round.
 *
 * @returns {{ from: {x:number,y:number}[], to: {x:number,y:number}[] }}
 */
export function alignLines(fromPoints, toPoints, { curve = 'linear', density = 48 } = {}) {
  const a = normalisePoints(fromPoints);
  const b = normalisePoints(toPoints);
  if (a.length === 0 || b.length === 0) return { from: a.length ? a : b, to: b.length ? b : a };
  const lists = [paramsOf(a), paramsOf(b)];
  if (curve === 'smooth') {
    const dense = Array.from({ length: density + 1 }, (_, i) => i / density);
    lists.push(dense);
  }
  const params = mergeParams(...lists);
  return { from: resample(a, params, curve), to: resample(b, params, curve) };
}

/** Point-by-point blend of two equal-length lines. t = 0 gives `from`, t = 1 gives `to`. */
export function mixPoints(from, to, t) {
  const n = Math.min(from.length, to.length);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = { x: lerp(from[i].x, to[i].x, t), y: lerp(from[i].y, to[i].y, t) };
  }
  return out;
}

function closeArea(d, points, baseline) {
  if (baseline == null || points.length === 0) return d;
  return `${d} L${round(points[points.length - 1].x)},${round(baseline)} L${round(points[0].x)},${round(baseline)} Z`;
}

/**
 * SVG path data for a line.
 * @param {Array} points `[x, y]` pairs or `{ x, y }` objects, in SVG units.
 * @param {{ curve?: 'linear'|'smooth', baseline?: number }} [options]
 *   `baseline` closes the path down to that y, for an area fill.
 */
export function linePath(points, { curve = 'linear', baseline } = {}) {
  const pts = normalisePoints(points);
  if (pts.length === 0) return '';
  let d = `M${round(pts[0].x)},${round(pts[0].y)}`;
  if (pts.length === 1) return closeArea(`${d} L${round(pts[0].x)},${round(pts[0].y)}`, pts, baseline);
  if (curve === 'smooth' && isMonotonicX(pts)) {
    const m = monotoneTangents(pts);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const h = (b.x - a.x) / 3;
      d += ` C${round(a.x + h)},${round(a.y + m[i] * h)} ${round(b.x - h)},${round(b.y - m[i + 1] * h)} ${round(b.x)},${round(b.y)}`;
    }
  } else {
    for (let i = 1; i < pts.length; i++) d += ` L${round(pts[i].x)},${round(pts[i].y)}`;
  }
  return closeArea(d, pts, baseline);
}

/**
 * Lay out bars inside a box that is 1 wide and 1 tall.
 * Each bar gets `x` (left edge), `w` (width) and `h` (height), all 0 to 1.
 */
export function barLayout(values, { max, gap = 0.3 } = {}) {
  const list = Array.from(values, Number);
  const n = list.length;
  if (n === 0) return [];
  const top = max > 0 ? max : Math.max(...list, 0) || 1;
  const slot = 1 / n;
  const w = slot * (1 - Math.min(0.9, Math.max(0, gap)));
  return list.map((v, i) => ({
    x: i * slot + (slot - w) / 2,
    w,
    h: Math.min(1, Math.max(0, v / top)),
  }));
}

/**
 * Give two bar layouts the same length so they can be tweened.
 * A bar that only exists in the new layout grows up from zero in its final
 * place; a bar that only exists in the old one sinks to zero and slides off
 * to the right edge.
 */
export function alignBars(from, to) {
  const n = Math.max(from.length, to.length);
  const a = [];
  const b = [];
  for (let i = 0; i < n; i++) {
    const f = from[i];
    const t = to[i];
    a.push(f || { x: t.x, w: t.w, h: 0 });
    b.push(t || { x: 1, w: 0, h: 0 });
  }
  return { from: a, to: b };
}

/** Blend two equal-length bar layouts. */
export function mixBars(from, to, t) {
  return from.map((f, i) => ({
    x: lerp(f.x, to[i].x, t),
    w: lerp(f.w, to[i].w, t),
    h: lerp(f.h, to[i].h, t),
  }));
}
