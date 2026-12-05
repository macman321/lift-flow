/**
 * undoToast(): the "hand off". After an action, say what happened and offer
 * Undo, without stopping the person from carrying on.
 */

import { animate, prefersReducedMotion, settled } from './env.js';
import { DURATION, EASE_OUT } from './timing.js';

let current = null;
const regions = new WeakMap();

function regionFor(container) {
  let region = regions.get(container);
  if (region && region.isConnected) return region;
  region = document.createElement('div');
  region.className = 'lf-toast-region';
  // A live region must exist before its content changes to be read reliably.
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('aria-atomic', 'true');
  container.appendChild(region);
  regions.set(container, region);
  return region;
}

const isEditable = (el) =>
  !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''));

/**
 * @param {string|Node} message What happened, in a few words ("Rent removed").
 * @param {object} [options]
 * @param {() => void} [options.onUndo] Put things back. Without it, no Undo button is shown.
 * @param {(reason: 'timeout'|'undo'|'replaced'|'dismiss') => void} [options.onDismiss] Called once when the toast goes away.
 * @param {number} [options.duration=6000] Milliseconds before it leaves by itself. 0 keeps it until dismissed.
 * @param {string} [options.undoLabel='Undo']
 * @param {boolean} [options.shortcut=true] Ctrl/Cmd+Z triggers Undo while the toast is visible.
 * @param {HTMLElement} [options.container=document.body]
 * @param {HTMLElement} [options.returnFocus] Element to focus after Undo if the toast held focus.
 * @returns {{ el: HTMLElement, dismiss(): void, undo(): void }}
 */
export function undoToast(message, options = {}) {
  const {
    onUndo,
    onDismiss,
    duration = 6000,
    undoLabel = 'Undo',
    shortcut = true,
    container = document.body,
    returnFocus,
  } = options;

  // One toast at a time: a new action replaces the previous hand-off.
  if (current) current.close('replaced', true);

  const region = regionFor(container);
  const el = document.createElement('div');
  el.className = 'lf-toast';

  const text = document.createElement('span');
  text.className = 'lf-toast-message';
  if (message instanceof Node) text.appendChild(message);
  else text.textContent = String(message);
  el.appendChild(text);

  let button = null;
  if (typeof onUndo === 'function') {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'lf-toast-undo';
    button.textContent = undoLabel;
    el.appendChild(button);
  }

  let closed = false;
  let timer = 0;
  let remaining = duration;
  let startedAt = 0;
  let holds = 0;

  const run = () => {
    if (closed || holds > 0 || !(remaining > 0) || timer) return;
    startedAt = Date.now();
    timer = setTimeout(() => close('timeout'), remaining);
  };
  const pause = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    // Always leave enough time to reach the button after looking away.
    remaining = Math.max(1500, remaining - (Date.now() - startedAt));
  };
  const hold = () => {
    holds++;
    pause();
  };
  const release = () => {
    holds = Math.max(0, holds - 1);
    run();
  };

  const onVisibility = () => (document.hidden ? pause() : run());
  const onKey = (ev) => {
    if (closed) return;
    const z = (ev.key === 'z' || ev.key === 'Z') && (ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey;
    if (z && shortcut && button && !isEditable(ev.target)) {
      ev.preventDefault();
      undo();
    } else if (ev.key === 'Escape' && el.contains(document.activeElement)) {
      ev.preventDefault();
      close('dismiss');
    }
  };

  function close(reason, instant = false) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    timer = 0;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onVisibility);
    if (current === handle) current = null;
    const hadFocus = el.contains(document.activeElement);
    const remove = () => el.remove();
    if (instant || prefersReducedMotion()) {
      remove();
    } else {
      el.style.pointerEvents = 'none';
      const out = animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: DURATION.quick, easing: 'ease-out', fill: 'forwards' });
      if (out) settled(out).then(remove);
      else remove();
    }
    if (hadFocus && returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    if (typeof onDismiss === 'function') onDismiss(reason);
  }

  function undo() {
    if (closed || !button) return;
    close('undo');
    onUndo();
  }

  if (button) button.addEventListener('click', undo);
  el.addEventListener('pointerenter', hold);
  el.addEventListener('pointerleave', release);
  el.addEventListener('focusin', hold);
  el.addEventListener('focusout', release);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('visibilitychange', onVisibility);

  const handle = { el, close, dismiss: () => close('dismiss'), undo };
  current = handle;

  region.replaceChildren(el);
  if (!prefersReducedMotion()) {
    animate(
      el,
      [
        { opacity: 0, transform: 'translate3d(0, 12px, 0)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: DURATION.flow, easing: EASE_OUT },
    );
  }
  run();

  return { el, dismiss: handle.dismiss, undo };
}
