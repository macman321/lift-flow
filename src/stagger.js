/**
 * stagger(): a list or view arrives one piece after another.
 */

import { animate, prefersReducedMotion, settled } from './env.js';
import { DURATION, EASE_OUT, staggerDelays } from './timing.js';

function toList(elements) {
  if (!elements) return [];
  if (typeof elements === 'string') return Array.from(document.querySelectorAll(elements));
  if (typeof Element !== 'undefined' && elements instanceof Element) return Array.from(elements.children);
  return Array.from(elements).filter(Boolean);
}

/**
 * @param {Element|Element[]|NodeList|string} elements An element means "its children".
 * @param {object} [options]
 * @param {number} [options.each=45] Milliseconds between one element and the next.
 * @param {number} [options.duration=320] Milliseconds for each element.
 * @param {number} [options.distance=12] Pixels each element travels upwards. Use a negative value to come from above.
 * @param {number} [options.maxTotal=700] The whole entry never takes longer than this; long lists get tighter gaps.
 * @param {string} [options.easing]
 * @returns {{ finished: Promise<void>, cancel(): void }}
 */
export function stagger(elements, options = {}) {
  const { each = 45, duration = DURATION.enter, distance = 12, maxTotal = 700, easing = EASE_OUT } = options;
  const list = toList(elements);
  if (list.length === 0 || prefersReducedMotion()) {
    return { finished: Promise.resolve(), cancel() {} };
  }
  const delays = staggerDelays(list.length, { each, duration, maxTotal });
  const animations = list
    .map((el, i) =>
      animate(
        el,
        [
          { opacity: 0, transform: `translate3d(0, ${distance}px, 0)` },
          { opacity: 1, transform: 'none' },
        ],
        // 'backwards' keeps each element hidden while it waits its turn and
        // leaves no styles behind afterwards.
        { duration, delay: delays[i], easing, fill: 'backwards' },
      ),
    )
    .filter(Boolean);
  return {
    finished: Promise.all(animations.map(settled)).then(() => {}),
    cancel() {
      for (const a of animations) a.cancel();
    },
  };
}
