/**
 * Environment helpers: reduced motion, feature checks, and the shared
 * screen-reader announcer. Nothing here touches the DOM at import time.
 */

let override = null;

/**
 * Should motion be skipped?
 * True when the person asked their device to reduce motion, or when
 * `setReducedMotion(true)` was called (for an in-app "Reduce motion" switch).
 */
export function prefersReducedMotion() {
  if (override !== null) return override;
  if (typeof matchMedia !== 'function') return false;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Force reduced motion on or off for every lift-flow module.
 * Pass `null` to follow the device setting again (the default).
 */
export function setReducedMotion(value) {
  override = value === null || value === undefined ? null : Boolean(value);
  if (typeof document !== 'undefined' && document.documentElement) {
    if (override === null) delete document.documentElement.dataset.lfMotion;
    else document.documentElement.dataset.lfMotion = override ? 'reduce' : 'full';
  }
}

let linearEasing;
/** Does this browser understand the CSS `linear()` easing function? */
export function supportsLinearEasing() {
  if (linearEasing === undefined) {
    linearEasing =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('transition-timing-function', 'linear(0, 0.5, 1)');
  }
  return linearEasing;
}

/** Run a Web Animation if the browser can; returns the Animation or null. */
export function animate(el, keyframes, options) {
  if (!el || typeof el.animate !== 'function') return null;
  try {
    return el.animate(keyframes, options);
  } catch {
    return null;
  }
}

/** Resolves when an animation ends, however it ends. */
export function settled(animation) {
  if (!animation || !animation.finished) return Promise.resolve();
  return animation.finished.then(
    () => {},
    () => {},
  );
}

const regions = { polite: null, assertive: null };
let clearTimer = 0;

function region(kind) {
  if (regions[kind] && regions[kind].isConnected) return regions[kind];
  const el = document.createElement('div');
  el.className = 'lf-announcer';
  el.setAttribute('aria-live', kind);
  el.setAttribute('aria-atomic', 'true');
  if (kind === 'polite') el.setAttribute('role', 'status');
  // Visually hidden without relying on the stylesheet being loaded.
  el.style.cssText =
    'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0';
  document.body.appendChild(el);
  regions[kind] = el;
  return el;
}

/**
 * Tell screen-reader users what just happened ("Rent moved to position 2 of 5").
 * @param {string} message
 * @param {{ assertive?: boolean }} [options] Use assertive only for things that cannot wait.
 */
export function announce(message, { assertive = false } = {}) {
  if (typeof document === 'undefined' || !document.body) return;
  const el = region(assertive ? 'assertive' : 'polite');
  // Clearing first makes sure the same message twice in a row is read twice.
  el.textContent = '';
  clearTimeout(clearTimer);
  setTimeout(() => {
    el.textContent = String(message);
  }, 30);
  clearTimer = setTimeout(() => {
    el.textContent = '';
  }, 8000);
}

/** Create the announcer regions ahead of time so the first message is read reliably. */
export function primeAnnouncer() {
  if (typeof document === 'undefined' || !document.body) return;
  region('polite');
  region('assertive');
}
