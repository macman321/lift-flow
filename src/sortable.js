/**
 * sortable(): pick a card up, neighbours flow out of the way, drop it and it
 * settles with a spring. Works with mouse, touch, pen and keyboard.
 */

import { animate, announce, prefersReducedMotion, primeAnnouncer, settled, supportsLinearEasing } from './env.js';
import { cancelFlip, flip } from './flip.js';
import { clampIndex, countColumns, detectAxis, targetIndex } from './reorder.js';
import { SPRING_PRESETS, spring } from './spring.js';
import { DURATION, EASE_SPRING_FALLBACK, clamp } from './timing.js';

const DEFAULT_IGNORE =
  'a[href], button, input, textarea, select, label, summary, [contenteditable=""], [contenteditable="true"], [data-lf-no-drag]';

const DEFAULT_MESSAGES = {
  instructions: 'Press Space to pick up. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.',
  roleDescription: 'sortable item',
  pickedUp: ({ label, position, total }) =>
    `Picked up ${label}. Position ${position} of ${total}. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.`,
  moved: ({ label, position, total }) => `${label}, position ${position} of ${total}.`,
  dropped: ({ label, position, total, changed }) =>
    changed ? `Dropped ${label} at position ${position} of ${total}.` : `Dropped ${label}. It stayed at position ${position} of ${total}.`,
  cancelled: ({ label, position, total }) => `Reorder cancelled. ${label} is back at position ${position} of ${total}.`,
  sorted: ({ label, position, total }) => `${label} moved to position ${position} of ${total}.`,
};

let helpId = 0;

function scrollParent(el) {
  let node = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = getComputedStyle(node);
    const scrollY = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
    const scrollX = /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1;
    if (scrollY || scrollX) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * @param {HTMLElement} listEl The element whose children can be sorted.
 * @param {object} [options]
 * @param {string} [options.items] Selector for sortable children. Default: every child element.
 * @param {string} [options.handle] Selector for a drag handle inside each item. Default: the whole item.
 * @param {string} [options.ignore] Selector for parts that never start a drag (links, buttons and fields by default).
 * @param {number} [options.longPress=220] Milliseconds to hold before a touch or pen drag starts, so the list still scrolls.
 * @param {number} [options.liftScale=1.03] How much the grabbed item grows.
 * @param {number} [options.tilt=0] Degrees the grabbed item tilts.
 * @param {'auto'|'x'|'y'|'grid'} [options.axis='auto'] Layout of the list. 'auto' works it out.
 * @param {boolean} [options.keyboard=true] Space, arrows, Enter, Escape.
 * @param {boolean} [options.autoScroll=true] Scroll when dragging near the edge.
 * @param {(item: HTMLElement) => string} [options.label] Name of an item for announcements.
 * @param {object} [options.messages] Override announcement texts (see README).
 * @param {(event: {from:number,to:number,item:HTMLElement,items:HTMLElement[]}) => void} [options.onSort]
 * @param {(event: {index:number,item:HTMLElement}) => void} [options.onStart]
 * @param {(event: {index:number,item:HTMLElement}) => void} [options.onCancel]
 * @returns {{ destroy(): void, move(from:number, to:number): Promise<void>, refresh(): void, items(): HTMLElement[] }}
 */
export function sortable(listEl, options = {}) {
  if (!listEl || listEl.nodeType !== 1) throw new TypeError('sortable(listEl): listEl must be an element');
  const opts = {
    items: null,
    handle: null,
    ignore: DEFAULT_IGNORE,
    longPress: 220,
    liftScale: 1.03,
    tilt: 0,
    axis: 'auto',
    keyboard: true,
    autoScroll: true,
    ...options,
  };
  const messages = { ...DEFAULT_MESSAGES, ...(options.messages || {}) };
  const MOUSE_THRESHOLD = 5;
  const TOUCH_SLOP = 10;
  const root = document.documentElement;

  let destroyed = false;
  let pending = null; // pointer is down, drag not started yet
  let drag = null; // pointer drag in progress
  let kb = null; // keyboard move in progress
  let swallowClick = false;

  const getItems = () =>
    Array.from(listEl.children).filter(
      (el) => !el.hasAttribute('data-lf-static') && (!opts.items || el.matches(opts.items)),
    );

  const labelOf = (item) => {
    if (typeof opts.label === 'function') return String(opts.label(item));
    const text = item.getAttribute('aria-label') || item.dataset.lfLabel || item.textContent || 'Item';
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
  };

  const say = (key, item, index, extra = {}) => {
    const total = getItems().length;
    announce(messages[key]({ label: labelOf(item), position: index + 1, total, item, ...extra }));
  };

  // --- set-up ---------------------------------------------------------------

  let help = null;
  if (opts.keyboard) {
    help = document.createElement('span');
    help.id = `lf-sortable-help-${++helpId}`;
    help.hidden = true;
    help.textContent = messages.instructions;
    document.body.appendChild(help);
    primeAnnouncer();
  }

  const prepared = new Set();
  function prepare() {
    for (const item of getItems()) {
      if (prepared.has(item)) continue;
      prepared.add(item);
      item.classList.add('lf-item');
      if (opts.keyboard) {
        if (!item.hasAttribute('tabindex')) {
          item.tabIndex = 0;
          item.dataset.lfTabindex = '';
        }
        if (!item.hasAttribute('aria-roledescription')) {
          item.setAttribute('aria-roledescription', messages.roleDescription);
          item.dataset.lfRoledesc = '';
        }
        if (!item.hasAttribute('aria-describedby')) {
          item.setAttribute('aria-describedby', help.id);
          item.dataset.lfDescribed = '';
        }
      }
    }
  }
  listEl.classList.add('lf-sortable');
  prepare();
  const observer = typeof MutationObserver === 'function' ? new MutationObserver(prepare) : null;
  if (observer) observer.observe(listEl, { childList: true });

  // --- shared helpers -------------------------------------------------------

  /** Put `item` at `index` among the sortable items. */
  function place(item, index) {
    const others = getItems().filter((el) => el !== item);
    let before = others[index] || null;
    if (!before && others.length) before = others[others.length - 1].nextSibling;
    if (before === item || (item.parentNode === listEl && item.nextSibling === before)) return;
    // moveBefore keeps focus and running animations where the browser has it.
    if (typeof listEl.moveBefore === 'function' && item.parentNode === listEl) {
      try {
        listEl.moveBefore(item, before);
        return;
      } catch {
        /* fall through */
      }
    }
    listEl.insertBefore(item, before);
  }

  const origin = () => {
    const r = listEl.getBoundingClientRect();
    return { x: r.left - listEl.scrollLeft, y: r.top - listEl.scrollTop };
  };

  const plainRect = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height });

  function settle(item, fromTransform) {
    item.classList.remove('lf-lifted');
    item.style.transform = '';
    item.style.willChange = '';
    if (prefersReducedMotion() || !fromTransform) return Promise.resolve();
    const s = spring(SPRING_PRESETS.settle);
    item.classList.add('lf-settling');
    const anim = animate(item, [{ transform: fromTransform }, { transform: 'none' }], {
      duration: clamp(s.duration, 200, 400),
      easing: supportsLinearEasing() ? s.easing(28) : EASE_SPRING_FALLBACK,
    });
    return settled(anim).then(() => item.classList.remove('lf-settling'));
  }

  function emitSort(item, from, to) {
    const detail = { from, to, item, items: getItems() };
    if (typeof opts.onSort === 'function') opts.onSort(detail);
    listEl.dispatchEvent(new CustomEvent('lf:sort', { detail, bubbles: true }));
  }

  // --- pointer drag ---------------------------------------------------------

  function onPointerDown(ev) {
    if (destroyed || opts.disabled || pending || drag) return;
    if (!ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    const item = getItems().find((el) => el.contains(target));
    if (!item) return;
    if (opts.handle) {
      const handle = target.closest(opts.handle);
      if (!handle || !item.contains(handle)) return;
    } else if (opts.ignore) {
      const blocked = target.closest(opts.ignore);
      if (blocked && blocked !== item && item.contains(blocked)) return;
    }
    if (kb) dropKeyboard();

    const hold = ev.pointerType !== 'mouse' && opts.longPress > 0;
    pending = {
      item,
      pointerId: ev.pointerId,
      type: ev.pointerType,
      startX: ev.clientX,
      startY: ev.clientY,
      x: ev.clientX,
      y: ev.clientY,
      timer: hold ? setTimeout(begin, opts.longPress) : 0,
      hold,
    };
    addEventListener('pointermove', onPointerMove, true);
    addEventListener('pointerup', onPointerUp, true);
    addEventListener('pointercancel', onPointerCancel, true);
  }

  function stopTracking() {
    removeEventListener('pointermove', onPointerMove, true);
    removeEventListener('pointerup', onPointerUp, true);
    removeEventListener('pointercancel', onPointerCancel, true);
    if (pending) clearTimeout(pending.timer);
    pending = null;
  }

  function begin() {
    if (!pending || drag) return;
    const p = pending;
    clearTimeout(p.timer);
    pending = null;
    const { item } = p;
    if (!item.isConnected) return stopTracking();

    const items = getItems();
    cancelFlip(items);
    const rects = items.map((el) => plainRect(el.getBoundingClientRect()));
    const index = items.indexOf(item);
    const rect = rects[index];
    drag = {
      item,
      items,
      rects,
      origin: origin(),
      startIndex: index,
      index,
      pointerId: p.pointerId,
      type: p.type,
      x: p.x,
      y: p.y,
      grabX: p.x - rect.left,
      grabY: p.y - rect.top,
      axis: opts.axis === 'auto' ? detectAxis(rects) : opts.axis,
      lift: spring({ ...SPRING_PRESETS.lift, from: 0, to: 1 }),
      startedAt: performance.now(),
      scroller: opts.autoScroll ? scrollParent(listEl) : null,
      raf: 0,
      tx: 0,
      ty: 0,
      transform: '',
    };
    item.classList.add('lf-lifted');
    item.style.willChange = 'transform';
    listEl.classList.add('lf-sorting');
    root.classList.add('lf-dragging');
    const selection = typeof getSelection === 'function' ? getSelection() : null;
    if (selection && selection.rangeCount && !selection.isCollapsed) selection.removeAllRanges();
    addEventListener('keydown', onDragKey, true);
    if (typeof opts.onStart === 'function') opts.onStart({ index, item });
    frame(performance.now());
  }

  function slotNow() {
    const o = origin();
    const dx = o.x - drag.origin.x;
    const dy = o.y - drag.origin.y;
    return { dx, dy, rect: drag.rects[drag.index] };
  }

  function paint(now) {
    const { dx, dy, rect } = slotNow();
    drag.tx = drag.x - drag.grabX - (rect.left + dx);
    drag.ty = drag.y - drag.grabY - (rect.top + dy);
    let scale = 1;
    let tilt = 0;
    if (!prefersReducedMotion()) {
      const k = drag.lift.value(now - drag.startedAt);
      scale = 1 + (opts.liftScale - 1) * k;
      tilt = opts.tilt * k;
    }
    drag.transform =
      `translate3d(${drag.tx.toFixed(1)}px, ${drag.ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})` +
      (tilt ? ` rotate(${tilt.toFixed(2)}deg)` : '');
    drag.item.style.transform = drag.transform;
    return { dx, dy, rect };
  }

  function frame(now) {
    if (!drag) return;
    drag.raf = 0;
    autoScroll();
    const { dx, dy, rect } = paint(now);
    const point = {
      x: rect.left + dx + rect.width / 2 + drag.tx,
      y: rect.top + dy + rect.height / 2 + drag.ty,
    };
    const shifted = dx || dy ? drag.rects.map((r) => ({ ...r, left: r.left + dx, top: r.top + dy })) : drag.rects;
    const next = targetIndex(shifted, drag.index, point, drag.axis);
    if (next !== drag.index) {
      reorderTo(next);
      paint(now);
    }
    drag.raf = requestAnimationFrame(frame);
  }

  /** Move the dragged item to `index` in the DOM; everyone else flows to their new place. */
  function reorderTo(index) {
    const { item } = drag;
    const others = drag.items.filter((el) => el !== item);
    const tx = drag.tx;
    const ty = drag.ty;
    const rest = new Map();
    flip(others, () => place(item, index), { onRest: (el, r) => rest.set(el, plainRect(r)) });
    // flip measured everyone at rest before animating; reuse that for hit-testing.
    drag.items = getItems();
    drag.origin = origin();
    drag.rects = drag.items.map((el) => {
      if (el !== item) return rest.get(el) || plainRect(el.getBoundingClientRect());
      const r = el.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      // Undo our own transform: scale and tilt keep the centre in place.
      return { left: r.left + r.width / 2 - tx - w / 2, top: r.top + r.height / 2 - ty - h / 2, width: w, height: h };
    });
    drag.index = drag.items.indexOf(item);
  }

  function autoScroll() {
    if (!opts.autoScroll) return;
    const EDGE = 56;
    const MAX = 14;
    const speed = (pos, start, end) => {
      if (pos < start + EDGE) return -MAX * clamp((start + EDGE - pos) / EDGE, 0, 1);
      if (pos > end - EDGE) return MAX * clamp((pos - (end - EDGE)) / EDGE, 0, 1);
      return 0;
    };
    const el = drag.scroller;
    if (el) {
      const r = el.getBoundingClientRect();
      const vy = speed(drag.y, Math.max(0, r.top), Math.min(innerHeight, r.bottom));
      const vx = speed(drag.x, Math.max(0, r.left), Math.min(innerWidth, r.right));
      if (vy) el.scrollTop += vy;
      if (vx) el.scrollLeft += vx;
      if (vy || vx) return;
    }
    const vy = speed(drag.y, 0, innerHeight);
    if (vy) scrollBy(0, vy);
  }

  function onPointerMove(ev) {
    const state = drag || pending;
    if (!state || ev.pointerId !== state.pointerId) return;
    state.x = ev.clientX;
    state.y = ev.clientY;
    if (drag) {
      if (ev.cancelable) ev.preventDefault();
      return;
    }
    const moved = Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY);
    if (pending.hold) {
      // Moving before the hold completes means the person is scrolling.
      if (moved > TOUCH_SLOP) stopTracking();
    } else if (moved > MOUSE_THRESHOLD) {
      begin();
    }
  }

  function onPointerUp(ev) {
    const state = drag || pending;
    if (!state || ev.pointerId !== state.pointerId) return;
    if (drag) finishDrag(false);
    else stopTracking();
  }

  function onPointerCancel(ev) {
    const state = drag || pending;
    if (!state || ev.pointerId !== state.pointerId) return;
    if (drag) finishDrag(true);
    else stopTracking();
  }

  function onDragKey(ev) {
    if (drag && ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      finishDrag(true);
    }
  }

  function finishDrag(cancelled) {
    if (!drag) return;
    const d = drag;
    if (d.raf) cancelAnimationFrame(d.raf);
    if (cancelled && d.index !== d.startIndex) {
      reorderTo(d.startIndex);
    }
    paint(performance.now());
    const from = d.startIndex;
    const to = d.index;
    const fromTransform = d.transform;
    drag = null;
    stopTracking();
    removeEventListener('keydown', onDragKey, true);
    listEl.classList.remove('lf-sorting');
    root.classList.remove('lf-dragging');
    // The click that follows a drag belongs to the drag, not to the card.
    // It is dispatched right after pointerup, before any timer can run.
    swallowClick = true;
    setTimeout(() => {
      swallowClick = false;
    }, 0);
    settle(d.item, fromTransform);
    if (cancelled) {
      say('cancelled', d.item, to);
      if (typeof opts.onCancel === 'function') opts.onCancel({ index: to, item: d.item });
    } else if (from !== to) {
      say('sorted', d.item, to);
      emitSort(d.item, from, to);
    }
  }

  function onClickCapture(ev) {
    if (swallowClick) {
      swallowClick = false;
      ev.stopPropagation();
      ev.preventDefault();
    }
  }

  // Touch scrolling is decided by touch events, so this is where a started
  // drag tells the browser not to scroll.
  function onTouchMove(ev) {
    if (drag && ev.cancelable) ev.preventDefault();
  }
  const onContextMenu = (ev) => {
    if (drag || (pending && pending.hold)) ev.preventDefault();
  };
  const onNativeDrag = (ev) => {
    if (drag || pending) ev.preventDefault();
  };
  const onSelectStart = (ev) => {
    if (drag) ev.preventDefault();
  };

  // --- keyboard ---------------------------------------------------------------

  const kbBase = () => (prefersReducedMotion() ? '' : `scale(${opts.liftScale})`);

  function pickUpKeyboard(item) {
    const items = getItems();
    const index = items.indexOf(item);
    kb = { item, startIndex: index, index, moving: false };
    item.classList.add('lf-lifted');
    listEl.classList.add('lf-sorting');
    const base = kbBase();
    if (base) {
      item.style.transform = base;
      animate(item, [{ transform: 'none' }, { transform: base }], {
        duration: DURATION.quick,
        easing: EASE_SPRING_FALLBACK,
      });
    }
    if (typeof opts.onStart === 'function') opts.onStart({ index, item });
    say('pickedUp', item, index);
  }

  function moveKeyboard(index) {
    const items = getItems();
    const to = clampIndex(index, items.length);
    if (to === kb.index) return;
    const { item } = kb;
    kb.moving = true;
    const base = kb.cancelling ? '' : kbBase();
    if (kb.cancelling) item.style.transform = '';
    flip(items, () => place(item, to), { baseTransform: (el) => (el === item ? base : '') });
    if (document.activeElement !== item) item.focus({ preventScroll: true });
    kb.moving = false;
    kb.index = to;
    if (typeof item.scrollIntoView === 'function') item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!kb.cancelling) say('moved', item, to);
  }

  function endKeyboard(cancelled) {
    if (!kb) return;
    const k = kb;
    const movedBack = cancelled && k.index !== k.startIndex;
    if (movedBack) {
      k.cancelling = true;
      moveKeyboard(k.startIndex);
    }
    kb = null;
    const base = movedBack ? '' : kbBase();
    listEl.classList.remove('lf-sorting');
    settle(k.item, base);
    return k;
  }

  function dropKeyboard() {
    const k = endKeyboard(false);
    if (!k) return;
    const changed = k.index !== k.startIndex;
    say('dropped', k.item, k.index, { changed });
    if (changed) emitSort(k.item, k.startIndex, k.index);
  }

  function cancelKeyboard() {
    const k = endKeyboard(true);
    if (!k) return;
    say('cancelled', k.item, k.startIndex);
    if (typeof opts.onCancel === 'function') opts.onCancel({ index: k.startIndex, item: k.item });
  }

  function onKeyDown(ev) {
    if (destroyed || opts.disabled || !opts.keyboard || drag) return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const item = ev.target;
    // Only keys pressed on the item itself; keys inside its buttons and fields are left alone.
    if (!(item instanceof Element) || item.parentElement !== listEl || !getItems().includes(item)) return;
    const space = ev.key === ' ' || ev.key === 'Spacebar';
    if (!kb) {
      if (space) {
        ev.preventDefault();
        pickUpKeyboard(item);
      }
      return;
    }
    if (kb.item !== item) return;
    const items = getItems();
    let step = 0;
    switch (ev.key) {
      case ' ':
      case 'Spacebar':
      case 'Enter':
        ev.preventDefault();
        dropKeyboard();
        return;
      case 'Escape':
        ev.preventDefault();
        ev.stopPropagation();
        cancelKeyboard();
        return;
      case 'Tab':
        dropKeyboard();
        return;
      case 'Home':
        ev.preventDefault();
        moveKeyboard(0);
        return;
      case 'End':
        ev.preventDefault();
        moveKeyboard(items.length - 1);
        return;
      case 'ArrowUp':
      case 'ArrowDown': {
        const rects = items.map((el) => el.getBoundingClientRect());
        const axis = opts.axis === 'auto' ? detectAxis(rects) : opts.axis;
        const jump = axis === 'grid' ? countColumns(rects) : 1;
        step = ev.key === 'ArrowUp' ? -jump : jump;
        break;
      }
      case 'ArrowLeft':
        step = -1;
        break;
      case 'ArrowRight':
        step = 1;
        break;
      default:
        return;
    }
    ev.preventDefault();
    moveKeyboard(kb.index + step);
  }

  function onFocusOut(ev) {
    if (!kb || kb.moving || ev.target !== kb.item) return;
    // Give a re-focus after a DOM move the chance to land first.
    const k = kb;
    setTimeout(() => {
      if (kb === k && document.activeElement !== k.item) dropKeyboard();
    }, 0);
  }

  // --- wiring -----------------------------------------------------------------

  listEl.addEventListener('pointerdown', onPointerDown);
  listEl.addEventListener('touchmove', onTouchMove, { passive: false });
  listEl.addEventListener('contextmenu', onContextMenu);
  listEl.addEventListener('dragstart', onNativeDrag);
  listEl.addEventListener('keydown', onKeyDown);
  listEl.addEventListener('focusout', onFocusOut);
  listEl.addEventListener('click', onClickCapture, true);
  document.addEventListener('selectstart', onSelectStart);

  return {
    /** The sortable items, in their current order. */
    items: getItems,
    /** Call after adding items by hand if they should be picked up straight away. */
    refresh: prepare,
    /**
     * Move an item from one index to another with the same flowing motion.
     * Does not call onSort. Useful for Undo.
     */
    move(from, to) {
      const items = getItems();
      const item = items[clampIndex(from, items.length)];
      if (!item) return Promise.resolve();
      return flip(items, () => place(item, clampIndex(to, items.length)));
    },
    destroy() {
      if (destroyed) return;
      if (drag) finishDrag(true);
      if (kb) cancelKeyboard();
      stopTracking();
      destroyed = true;
      if (observer) observer.disconnect();
      listEl.removeEventListener('pointerdown', onPointerDown);
      listEl.removeEventListener('touchmove', onTouchMove);
      listEl.removeEventListener('contextmenu', onContextMenu);
      listEl.removeEventListener('dragstart', onNativeDrag);
      listEl.removeEventListener('keydown', onKeyDown);
      listEl.removeEventListener('focusout', onFocusOut);
      listEl.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('selectstart', onSelectStart);
      removeEventListener('keydown', onDragKey, true);
      listEl.classList.remove('lf-sortable', 'lf-sorting');
      root.classList.remove('lf-dragging');
      for (const item of prepared) {
        item.classList.remove('lf-item', 'lf-lifted', 'lf-settling');
        if ('lfTabindex' in item.dataset) item.removeAttribute('tabindex');
        if ('lfRoledesc' in item.dataset) item.removeAttribute('aria-roledescription');
        if ('lfDescribed' in item.dataset) item.removeAttribute('aria-describedby');
        delete item.dataset.lfTabindex;
        delete item.dataset.lfRoledesc;
        delete item.dataset.lfDescribed;
      }
      prepared.clear();
      if (help) help.remove();
    },
  };
}
