/**
 * morphNumber(): a number counts to its new value instead of jumping.
 */

import { prefersReducedMotion } from './env.js';
import { createNumberFormatter, interpolateNumber, pickFormatOptions } from './number.js';
import { DURATION, easeOutCubic } from './timing.js';

const state = new WeakMap();

/**
 * @param {Element} el The element whose text shows the number.
 * @param {number} to The new value.
 * @param {object} [options]
 * @param {number} [options.from] Start value. Defaults to the value last shown by morphNumber (or `data-lf-value`); with neither, the number is simply set.
 * @param {number} [options.duration=360] Milliseconds.
 * @param {(t:number)=>number} [options.easing] Maps 0..1 to 0..1. The default eases out and never overshoots.
 * @param {(value:number)=>void} [options.onUpdate] Called with each in-between value.
 * @param {string} [options.locale] @param {string} [options.currency] @param {string} [options.style]
 * @param {(value:number)=>string} [options.format] Custom formatter.
 * Other Intl.NumberFormat options are passed through.
 * @returns {{ finished: Promise<void>, cancel(): void }}
 */
export function morphNumber(el, to, options = {}) {
  const { duration = DURATION.morph, easing = easeOutCubic, onUpdate } = options;
  const format = createNumberFormatter(pickFormatOptions(options));
  const target = Number(to);

  const previous = state.get(el);
  if (previous) previous.stop();

  let from = options.from;
  if (from === undefined && previous) from = previous.value;
  if (from === undefined && el.dataset && el.dataset.lfValue !== undefined) from = Number(el.dataset.lfValue);
  if (from === undefined || Number.isNaN(Number(from))) from = target;
  from = Number(from);

  el.classList.add('lf-number');
  if (!el.style.fontVariantNumeric) el.style.fontVariantNumeric = 'tabular-nums';

  let raf = 0;
  let resolve;
  const finished = new Promise((r) => (resolve = r));
  const record = { value: from, stop: () => {} };
  state.set(el, record);

  const show = (value) => {
    record.value = value;
    el.textContent = format(value);
    if (onUpdate) onUpdate(value);
  };
  const end = () => {
    if (el.dataset) el.dataset.lfValue = String(target);
    resolve();
  };

  const canAnimate = typeof requestAnimationFrame === 'function';
  if (!canAnimate || prefersReducedMotion() || duration <= 0 || from === target) {
    show(target);
    end();
    return { finished, cancel() {} };
  }

  let start = 0;
  const tick = (now) => {
    if (!start) start = now;
    const t = Math.min(1, (now - start) / duration);
    if (t >= 1) {
      raf = 0;
      show(target);
      end();
      return;
    }
    show(interpolateNumber(from, target, easing(t)));
    raf = requestAnimationFrame(tick);
  };
  // Stopping keeps the value currently on screen, so a new morph can pick up from there.
  record.stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    resolve();
  };
  show(from);
  raf = requestAnimationFrame(tick);

  return {
    finished,
    /** Jump straight to the final value. */
    cancel() {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      show(target);
      end();
    },
  };
}
