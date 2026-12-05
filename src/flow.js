/**
 * flow(): wrap a DOM update so the page flows from the old state to the new
 * one. Uses the View Transitions API where the browser has it; everywhere
 * else the update simply happens.
 */

import { prefersReducedMotion } from './env.js';

/** Can this browser animate same-document view transitions? */
export function supportsViewTransitions() {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
}

let active = 0;

/**
 * @param {() => void | Promise<void>} update Change the DOM in here (swap a view, toggle a theme, re-render a list).
 * @returns {Promise<boolean>} Resolves when the update is done and any transition has finished.
 *   The value is true if a view transition ran, false if the update was applied directly.
 *   Rejects if `update` throws.
 */
export async function flow(update) {
  if (typeof update !== 'function') throw new TypeError('flow(update): update must be a function');
  if (!supportsViewTransitions() || prefersReducedMotion() || document.visibilityState === 'hidden') {
    await update();
    return false;
  }
  const root = document.documentElement;
  root.classList.add('lf-flowing');
  active++;
  let transition;
  try {
    transition = document.startViewTransition(() => update());
  } catch {
    active--;
    if (active === 0) root.classList.remove('lf-flowing');
    await update();
    return false;
  }
  // A transition can be skipped (tab hidden, another one started). That is fine.
  let animated = true;
  transition.ready.catch(() => {
    animated = false;
  });
  try {
    await transition.updateCallbackDone;
    await transition.finished.catch(() => {});
  } finally {
    active--;
    if (active === 0) root.classList.remove('lf-flowing');
  }
  return animated;
}
