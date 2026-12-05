/**
 * flip(): let elements flow to their new place after a layout change.
 *
 * First, Last, Invert, Play: measure where things are, make the change,
 * measure again, then animate each element from where it was to where it is
 * now using only `transform`.
 */

import { animate, prefersReducedMotion, settled } from './env.js';
import { DURATION, EASE_OUT } from './timing.js';

const running = new WeakMap();

function toList(elements) {
  if (!elements) return [];
  if (typeof elements === 'string') return Array.from(document.querySelectorAll(elements));
  if (elements instanceof Element) return Array.from(elements.children);
  return Array.from(elements).filter(Boolean);
}

/** Stop any flip animation still running on these elements. */
export function cancelFlip(elements) {
  for (const el of toList(elements)) {
    const a = running.get(el);
    if (a) {
      a.cancel();
      running.delete(el);
    }
  }
}

/**
 * @param {Element|Element[]|NodeList|string} elements The elements that may move. An element means "its children".
 * @param {() => void} mutate Make your DOM change in here (reorder, remove, insert, toggle a class).
 * @param {object} [options]
 * @param {number} [options.duration=220]
 * @param {string} [options.easing]
 * @param {(el: Element) => string} [options.baseTransform] A transform the element keeps while it moves (advanced).
 * @param {(el: Element, rect: DOMRect) => void} [options.onRest] Receives each element's resting rectangle after the change (advanced).
 * @returns {Promise<void>} Resolves when everything has arrived.
 */
export function flip(elements, mutate, options = {}) {
  const { duration = DURATION.flow, easing = EASE_OUT, baseTransform, onRest } = options;
  const list = toList(elements);
  if (prefersReducedMotion() || duration <= 0) {
    cancelFlip(list);
    mutate();
    if (onRest) for (const el of list) if (el.isConnected) onRest(el, el.getBoundingClientRect());
    return Promise.resolve();
  }
  // First: where things appear right now (including any move still in flight).
  const first = new Map();
  for (const el of list) first.set(el, el.getBoundingClientRect());
  cancelFlip(list);
  mutate();
  // Last: where layout puts them now.
  const waits = [];
  for (const el of list) {
    if (!el.isConnected) continue;
    const a = first.get(el);
    const base = baseTransform ? baseTransform(el) || '' : '';
    const b = el.getBoundingClientRect();
    if (onRest) onRest(el, b);
    // Compare centres: a scale kept in `base` leaves the centre where it is.
    const dx = a.left + a.width / 2 - (b.left + b.width / 2);
    const dy = a.top + a.height / 2 - (b.top + b.height / 2);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (a.width === 0 && a.height === 0) continue;
    const anim = animate(
      el,
      [{ transform: `translate3d(${dx}px, ${dy}px, 0) ${base}`.trim() }, { transform: base || 'none' }],
      { duration, easing },
    );
    if (!anim) continue;
    running.set(el, anim);
    const done = settled(anim).then(() => {
      if (running.get(el) === anim) running.delete(el);
    });
    waits.push(done);
  }
  return Promise.all(waits).then(() => {});
}
