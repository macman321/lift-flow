/**
 * morphPath() and morphBars(): charts flow into their new shape, even when
 * the number of points changes.
 */

import { prefersReducedMotion } from './env.js';
import { alignBars, alignLines, barLayout, linePath, mixBars, mixPoints, normalisePoints } from './paths.js';
import { DURATION, easeInOutCubic } from './timing.js';

const lines = new WeakMap();

function tween(duration, easing, onFrame, onEnd) {
  let raf = 0;
  let start = 0;
  let resolve;
  const finished = new Promise((r) => (resolve = r));
  const tick = (now) => {
    if (!start) start = now;
    const t = Math.min(1, (now - start) / duration);
    if (t >= 1) {
      raf = 0;
      onEnd();
      resolve();
      return;
    }
    onFrame(easing(t));
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    finished,
    /** Stop where it is (used when a new morph takes over). */
    stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resolve();
    },
    /** Jump to the end. */
    cancel() {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      onEnd();
      resolve();
    },
  };
}

const canTween = () => typeof requestAnimationFrame === 'function' && !prefersReducedMotion();

/**
 * Morph an SVG `<path>` to a new line.
 *
 * @param {SVGPathElement} pathEl
 * @param {Array} toPoints `[x, y]` pairs or `{ x, y }` objects in SVG units. Any length.
 * @param {object} [options]
 * @param {number} [options.duration=360]
 * @param {'linear'|'smooth'} [options.curve='linear'] 'smooth' draws a curve that never overshoots the data.
 * @param {number} [options.baseline] Close the shape down to this y, for an area fill.
 * @param {Array} [options.from] Start line. Defaults to the line last drawn by morphPath on this element.
 * @param {(t:number)=>number} [options.easing]
 * @returns {{ finished: Promise<void>, cancel(): void }}
 */
export function morphPath(pathEl, toPoints, options = {}) {
  const { duration = DURATION.morph, curve = 'linear', baseline, easing = easeInOutCubic } = options;
  const target = normalisePoints(toPoints);
  const previous = lines.get(pathEl);
  if (previous && previous.run) previous.run.stop();

  const startPoints = options.from ? normalisePoints(options.from) : previous ? previous.points : null;
  const finalD = linePath(target, { curve, baseline });
  const record = { points: target, run: null };
  lines.set(pathEl, record);

  const finish = () => {
    record.points = target;
    record.run = null;
    pathEl.setAttribute('d', finalD);
  };

  if (!startPoints || startPoints.length === 0 || target.length === 0 || duration <= 0 || !canTween()) {
    finish();
    return { finished: Promise.resolve(), cancel() {} };
  }

  const { from, to } = alignLines(startPoints, target, { curve });
  record.points = from;
  const run = tween(
    duration,
    easing,
    (t) => {
      const mixed = mixPoints(from, to, t);
      // Remember the in-between line so an interrupted morph continues from what is on screen.
      record.points = mixed;
      pathEl.setAttribute('d', linePath(mixed, { baseline }));
    },
    finish,
  );
  record.run = run;
  return { finished: run.finished, cancel: run.cancel };
}

const bars = new WeakMap();

function paintBar(el, bar) {
  // translateX is a share of the bar's own box, which is as wide as the chart.
  el.style.transform = `translateX(${(bar.x * 100).toFixed(3)}%) scale(${bar.w.toFixed(5)}, ${Math.max(bar.h, 0.0001).toFixed(5)})`;
  el.style.opacity = bar.w <= 0.0005 ? '0' : '';
}

/**
 * Morph a bar chart to new values. The chart is a plain element; lift-flow
 * fills it with one child per bar and moves them with transforms only, so the
 * number of bars can change freely.
 *
 * @param {HTMLElement} container An element with a size (for example 100% x 120px).
 * @param {number[]} values
 * @param {object} [options]
 * @param {number} [options.max] Value that fills the full height. Defaults to the largest value.
 * @param {number} [options.gap=0.3] Share of each slot left empty between bars (0 to 0.9).
 * @param {number} [options.duration=360]
 * @param {string} [options.label] Accessible description of the chart ("Spend per day, Monday highest").
 * @param {(t:number)=>number} [options.easing]
 * @returns {{ finished: Promise<void>, cancel(): void }}
 */
export function morphBars(container, values, options = {}) {
  const { max, gap = 0.3, duration = DURATION.morph, label, easing = easeInOutCubic } = options;
  const target = barLayout(values, { max, gap });
  const previous = bars.get(container);
  if (previous && previous.run) previous.run.stop();
  const current = previous ? previous.layout : [];

  container.classList.add('lf-bars');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  if (label !== undefined) {
    container.setAttribute('role', 'img');
    container.setAttribute('aria-label', label);
  }

  const { from, to } = alignBars(current, target);
  let els = Array.from(container.querySelectorAll(':scope > .lf-bar'));
  while (els.length < from.length) {
    const el = document.createElement('span');
    el.className = 'lf-bar';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;inset:0;transform-origin:0 100%;';
    container.appendChild(el);
    els.push(el);
  }

  const record = { layout: from, run: null };
  bars.set(container, record);

  const finish = () => {
    record.layout = target;
    record.run = null;
    els.forEach((el, i) => {
      if (i < target.length) paintBar(el, target[i]);
      else el.remove();
    });
  };

  if (!canTween() || duration <= 0) {
    finish();
    return { finished: Promise.resolve(), cancel() {} };
  }

  from.forEach((bar, i) => paintBar(els[i], bar));
  const run = tween(
    duration,
    easing,
    (t) => {
      const mixed = mixBars(from, to, t);
      record.layout = mixed;
      mixed.forEach((bar, i) => paintBar(els[i], bar));
    },
    finish,
  );
  record.run = run;
  return { finished: run.finished, cancel: run.cancel };
}
