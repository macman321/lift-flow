/*! lift-flow 0.1.0 | MIT License | lift, flow, hand off */

// src/env.js
var override = null;
function prefersReducedMotion() {
  if (override !== null) return override;
  if (typeof matchMedia !== "function") return false;
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function setReducedMotion(value) {
  override = value === null || value === void 0 ? null : Boolean(value);
  if (typeof document !== "undefined" && document.documentElement) {
    if (override === null) delete document.documentElement.dataset.lfMotion;
    else document.documentElement.dataset.lfMotion = override ? "reduce" : "full";
  }
}
var linearEasing;
function supportsLinearEasing() {
  if (linearEasing === void 0) {
    linearEasing = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("transition-timing-function", "linear(0, 0.5, 1)");
  }
  return linearEasing;
}
function animate(el, keyframes, options) {
  if (!el || typeof el.animate !== "function") return null;
  try {
    return el.animate(keyframes, options);
  } catch {
    return null;
  }
}
function settled(animation) {
  if (!animation || !animation.finished) return Promise.resolve();
  return animation.finished.then(
    () => {
    },
    () => {
    }
  );
}
var regions = { polite: null, assertive: null };
var clearTimer = 0;
function region(kind) {
  if (regions[kind] && regions[kind].isConnected) return regions[kind];
  const el = document.createElement("div");
  el.className = "lf-announcer";
  el.setAttribute("aria-live", kind);
  el.setAttribute("aria-atomic", "true");
  if (kind === "polite") el.setAttribute("role", "status");
  el.style.cssText = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0";
  document.body.appendChild(el);
  regions[kind] = el;
  return el;
}
function announce(message, { assertive = false } = {}) {
  if (typeof document === "undefined" || !document.body) return;
  const el = region(assertive ? "assertive" : "polite");
  el.textContent = "";
  clearTimeout(clearTimer);
  setTimeout(() => {
    el.textContent = String(message);
  }, 30);
  clearTimer = setTimeout(() => {
    el.textContent = "";
  }, 8e3);
}
function primeAnnouncer() {
  if (typeof document === "undefined" || !document.body) return;
  region("polite");
  region("assertive");
}

// src/timing.js
var DURATION = {
  /** A tick, a toggle, something leaving. */
  quick: 160,
  /** Neighbours sliding out of the way, a toast arriving. */
  flow: 220,
  /** A chart or a number moving to its new value. */
  morph: 360,
  /** One element of a staggered entry. */
  enter: 320
};
var EASE_OUT = "cubic-bezier(.2, .8, .2, 1)";
var EASE_SPRING_FALLBACK = "cubic-bezier(.34, 1.56, .64, 1)";
var clamp = (value, min, max) => Math.min(max, Math.max(min, value));
var lerp = (a, b, t) => a + (b - a) * t;
var easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
var easeInOutCubic = (t) => {
  const k = clamp(t, 0, 1);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
function staggerDelays(count, { each = 45, duration = DURATION.enter, maxTotal = 700 } = {}) {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  if (n === 1) return [0];
  const room = Math.max(0, maxTotal - duration);
  const step = Math.max(0, Math.min(each, room / (n - 1)));
  return Array.from({ length: n }, (_, i) => Math.round(i * step * 100) / 100);
}

// src/flip.js
var running = /* @__PURE__ */ new WeakMap();
function toList(elements) {
  if (!elements) return [];
  if (typeof elements === "string") return Array.from(document.querySelectorAll(elements));
  if (elements instanceof Element) return Array.from(elements.children);
  return Array.from(elements).filter(Boolean);
}
function cancelFlip(elements) {
  for (const el of toList(elements)) {
    const a = running.get(el);
    if (a) {
      a.cancel();
      running.delete(el);
    }
  }
}
function flip(elements, mutate, options = {}) {
  const { duration = DURATION.flow, easing = EASE_OUT, baseTransform, onRest } = options;
  const list = toList(elements);
  if (prefersReducedMotion() || duration <= 0) {
    cancelFlip(list);
    mutate();
    if (onRest) {
      for (const el of list) if (el.isConnected) onRest(el, el.getBoundingClientRect());
    }
    return Promise.resolve();
  }
  const first = /* @__PURE__ */ new Map();
  for (const el of list) first.set(el, el.getBoundingClientRect());
  cancelFlip(list);
  mutate();
  const waits = [];
  for (const el of list) {
    if (!el.isConnected) continue;
    const a = first.get(el);
    const base = baseTransform ? baseTransform(el) || "" : "";
    const b = el.getBoundingClientRect();
    if (onRest) onRest(el, b);
    const dx = a.left + a.width / 2 - (b.left + b.width / 2);
    const dy = a.top + a.height / 2 - (b.top + b.height / 2);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (a.width === 0 && a.height === 0) continue;
    const anim = animate(
      el,
      [{ transform: `translate3d(${dx}px, ${dy}px, 0) ${base}`.trim() }, { transform: base || "none" }],
      { duration, easing }
    );
    if (!anim) continue;
    running.set(el, anim);
    const done = settled(anim).then(() => {
      if (running.get(el) === anim) running.delete(el);
    });
    waits.push(done);
  }
  return Promise.all(waits).then(() => {
  });
}

// src/reorder.js
function moveItem(list, from, to) {
  const copy = Array.from(list);
  const n = copy.length;
  if (n === 0) return copy;
  const a = clampIndex(from, n);
  const b = clampIndex(to, n);
  if (a === b) return copy;
  const [item] = copy.splice(a, 1);
  copy.splice(b, 0, item);
  return copy;
}
function clampIndex(index, length) {
  if (length <= 0) return 0;
  const i = Math.round(Number(index) || 0);
  return Math.min(length - 1, Math.max(0, i));
}
var centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
function detectAxis(rects) {
  if (rects.length < 2) return "y";
  let stacked = true;
  let inline = true;
  for (let i = 1; i < rects.length; i++) {
    const prev = rects[i - 1];
    const cur = rects[i];
    if (cur.top < prev.top + prev.height - 1) stacked = false;
    if (cur.left < prev.left + prev.width - 1) inline = false;
  }
  if (stacked) return "y";
  if (inline) return "x";
  return "grid";
}
function targetIndex(rects, current2, point, axis = detectAxis(rects)) {
  const n = rects.length;
  if (n < 2) return clampIndex(current2, n);
  if (axis === "x" || axis === "y") {
    let before = 0;
    for (let i = 0; i < n; i++) {
      if (i === current2) continue;
      const c = centre(rects[i]);
      if ((axis === "y" ? c.y : c.x) < (axis === "y" ? point.y : point.x)) before++;
    }
    return before;
  }
  let best = current2;
  let bestDistance = Infinity;
  for (let i = 0; i < n; i++) {
    const c = centre(rects[i]);
    const d = Math.hypot(c.x - point.x, c.y - point.y) - (i === current2 ? 0.5 : 0);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  return best;
}
function countColumns(rects) {
  if (rects.length === 0) return 1;
  const firstTop = rects[0].top;
  let columns = 0;
  for (const r of rects) {
    if (Math.abs(r.top - firstTop) < 2) columns++;
    else break;
  }
  return Math.max(1, columns);
}

// src/spring.js
var DEFAULTS = {
  stiffness: 600,
  damping: 34,
  mass: 1,
  velocity: 0,
  from: 0,
  to: 1,
  restDelta: 5e-3
};
var SPRING_PRESETS = {
  /** A firm settle with a small, friendly overshoot. Good for a dropped card. */
  settle: { stiffness: 600, damping: 34, mass: 1 },
  /** A quick pop for the lift when something is picked up. */
  lift: { stiffness: 700, damping: 30, mass: 1 },
  /** No overshoot at all (critically damped). Good for values such as money. */
  calm: { stiffness: 625, damping: 50, mass: 1 }
};
function progressAt(t, w0, zeta, v0) {
  if (t <= 0) return 0;
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const b = (zeta * w0 - v0) / wd;
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + b * Math.sin(wd * t));
  }
  if (zeta === 1) {
    return 1 - Math.exp(-w0 * t) * (1 + (w0 - v0) * t);
  }
  const root = Math.sqrt(zeta * zeta - 1);
  const r1 = -w0 * (zeta - root);
  const r2 = -w0 * (zeta + root);
  const a = (-v0 - r2) / (r1 - r2);
  return 1 - (a * Math.exp(r1 * t) + (1 - a) * Math.exp(r2 * t));
}
function spring(options = {}) {
  const config = { ...DEFAULTS, ...options };
  const { stiffness, damping, mass, from, to, restDelta } = config;
  if (!(stiffness > 0) || !(mass > 0) || !(damping >= 0)) {
    throw new RangeError("spring(): stiffness and mass must be > 0 and damping must be >= 0");
  }
  const distance = to - from;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const v0 = distance === 0 ? 0 : config.velocity / distance;
  const progress = (ms) => progressAt(ms / 1e3, w0, zeta, v0);
  const MAX_MS = 3e3;
  let duration = 0;
  if (damping === 0) {
    duration = MAX_MS;
  } else {
    for (let ms = MAX_MS; ms >= 0; ms -= 4) {
      if (Math.abs(1 - progress(ms)) > restDelta) {
        duration = Math.min(MAX_MS, ms + 4);
        break;
      }
    }
  }
  const samples = (count = 24) => {
    const n = Math.max(2, Math.floor(count));
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = progress(duration * i / (n - 1));
    out[0] = 0;
    out[n - 1] = 1;
    return out;
  };
  return {
    config,
    duration,
    progress,
    value: (ms) => ms >= duration ? to : from + distance * progress(ms),
    samples,
    /** A CSS `linear()` easing that replays this spring over `duration` ms. */
    easing: (count = 24) => `linear(${samples(count).map((v) => +v.toFixed(4)).join(", ")})`
  };
}

// src/sortable.js
var DEFAULT_IGNORE = 'a[href], button, input, textarea, select, label, summary, [contenteditable=""], [contenteditable="true"], [data-lf-no-drag]';
var DEFAULT_MESSAGES = {
  instructions: "Press Space to pick up. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.",
  roleDescription: "sortable item",
  pickedUp: ({ label, position, total }) => `Picked up ${label}. Position ${position} of ${total}. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.`,
  moved: ({ label, position, total }) => `${label}, position ${position} of ${total}.`,
  dropped: ({ label, position, total, changed }) => changed ? `Dropped ${label} at position ${position} of ${total}.` : `Dropped ${label}. It stayed at position ${position} of ${total}.`,
  cancelled: ({ label, position, total }) => `Reorder cancelled. ${label} is back at position ${position} of ${total}.`,
  sorted: ({ label, position, total }) => `${label} moved to position ${position} of ${total}.`
};
var helpId = 0;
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
function sortable(listEl, options = {}) {
  if (!listEl || listEl.nodeType !== 1) throw new TypeError("sortable(listEl): listEl must be an element");
  const opts = {
    items: null,
    handle: null,
    ignore: DEFAULT_IGNORE,
    longPress: 220,
    liftScale: 1.03,
    tilt: 0,
    axis: "auto",
    keyboard: true,
    autoScroll: true,
    ...options
  };
  const messages = { ...DEFAULT_MESSAGES, ...options.messages || {} };
  const MOUSE_THRESHOLD = 5;
  const TOUCH_SLOP = 10;
  const root = document.documentElement;
  let destroyed = false;
  let pending = null;
  let drag = null;
  let kb = null;
  let swallowClick = false;
  const getItems = () => Array.from(listEl.children).filter(
    (el) => !el.hasAttribute("data-lf-static") && (!opts.items || el.matches(opts.items))
  );
  const labelOf = (item) => {
    if (typeof opts.label === "function") return String(opts.label(item));
    const text = item.getAttribute("aria-label") || item.dataset.lfLabel || item.textContent || "Item";
    const clean = text.replace(/\s+/g, " ").trim();
    return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
  };
  const say = (key, item, index, extra = {}) => {
    const total = getItems().length;
    announce(messages[key]({ label: labelOf(item), position: index + 1, total, item, ...extra }));
  };
  let help = null;
  if (opts.keyboard) {
    help = document.createElement("span");
    help.id = `lf-sortable-help-${++helpId}`;
    help.hidden = true;
    help.textContent = messages.instructions;
    document.body.appendChild(help);
    primeAnnouncer();
  }
  const prepared = /* @__PURE__ */ new Set();
  function prepare() {
    for (const item of getItems()) {
      if (prepared.has(item)) continue;
      prepared.add(item);
      item.classList.add("lf-item");
      if (opts.keyboard) {
        if (!item.hasAttribute("tabindex")) {
          item.tabIndex = 0;
          item.dataset.lfTabindex = "";
        }
        if (!item.hasAttribute("aria-roledescription")) {
          item.setAttribute("aria-roledescription", messages.roleDescription);
          item.dataset.lfRoledesc = "";
        }
        if (!item.hasAttribute("aria-describedby")) {
          item.setAttribute("aria-describedby", help.id);
          item.dataset.lfDescribed = "";
        }
      }
    }
  }
  listEl.classList.add("lf-sortable");
  prepare();
  const observer = typeof MutationObserver === "function" ? new MutationObserver(prepare) : null;
  if (observer) observer.observe(listEl, { childList: true });
  function place(item, index) {
    const others = getItems().filter((el) => el !== item);
    let before = others[index] || null;
    if (!before && others.length) before = others[others.length - 1].nextSibling;
    if (before === item || item.parentNode === listEl && item.nextSibling === before) return;
    if (typeof listEl.moveBefore === "function" && item.parentNode === listEl) {
      try {
        listEl.moveBefore(item, before);
        return;
      } catch {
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
    item.classList.remove("lf-lifted");
    item.style.transform = "";
    item.style.willChange = "";
    if (prefersReducedMotion() || !fromTransform) return Promise.resolve();
    const s = spring(SPRING_PRESETS.settle);
    item.classList.add("lf-settling");
    const anim = animate(item, [{ transform: fromTransform }, { transform: "none" }], {
      duration: clamp(s.duration, 200, 400),
      easing: supportsLinearEasing() ? s.easing(28) : EASE_SPRING_FALLBACK
    });
    return settled(anim).then(() => item.classList.remove("lf-settling"));
  }
  function emitSort(item, from, to) {
    const detail = { from, to, item, items: getItems() };
    if (typeof opts.onSort === "function") opts.onSort(detail);
    listEl.dispatchEvent(new CustomEvent("lf:sort", { detail, bubbles: true }));
  }
  function onPointerDown(ev) {
    if (destroyed || opts.disabled || pending || drag) return;
    if (!ev.isPrimary || ev.pointerType === "mouse" && ev.button !== 0) return;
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
    const hold = ev.pointerType !== "mouse" && opts.longPress > 0;
    pending = {
      item,
      pointerId: ev.pointerId,
      type: ev.pointerType,
      startX: ev.clientX,
      startY: ev.clientY,
      x: ev.clientX,
      y: ev.clientY,
      timer: hold ? setTimeout(begin, opts.longPress) : 0,
      hold
    };
    addEventListener("pointermove", onPointerMove, true);
    addEventListener("pointerup", onPointerUp, true);
    addEventListener("pointercancel", onPointerCancel, true);
  }
  function stopTracking() {
    removeEventListener("pointermove", onPointerMove, true);
    removeEventListener("pointerup", onPointerUp, true);
    removeEventListener("pointercancel", onPointerCancel, true);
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
      axis: opts.axis === "auto" ? detectAxis(rects) : opts.axis,
      lift: spring({ ...SPRING_PRESETS.lift, from: 0, to: 1 }),
      startedAt: performance.now(),
      scroller: opts.autoScroll ? scrollParent(listEl) : null,
      raf: 0,
      tx: 0,
      ty: 0,
      transform: ""
    };
    item.classList.add("lf-lifted");
    item.style.willChange = "transform";
    listEl.classList.add("lf-sorting");
    root.classList.add("lf-dragging");
    const selection = typeof getSelection === "function" ? getSelection() : null;
    if (selection && selection.rangeCount && !selection.isCollapsed) selection.removeAllRanges();
    addEventListener("keydown", onDragKey, true);
    if (typeof opts.onStart === "function") opts.onStart({ index, item });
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
    drag.transform = `translate3d(${drag.tx.toFixed(1)}px, ${drag.ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})` + (tilt ? ` rotate(${tilt.toFixed(2)}deg)` : "");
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
      y: rect.top + dy + rect.height / 2 + drag.ty
    };
    const shifted = dx || dy ? drag.rects.map((r) => ({ ...r, left: r.left + dx, top: r.top + dy })) : drag.rects;
    const next = targetIndex(shifted, drag.index, point, drag.axis);
    if (next !== drag.index) {
      reorderTo(next);
      paint(now);
    }
    drag.raf = requestAnimationFrame(frame);
  }
  function reorderTo(index) {
    const { item } = drag;
    const others = drag.items.filter((el) => el !== item);
    const tx = drag.tx;
    const ty = drag.ty;
    const rest = /* @__PURE__ */ new Map();
    flip(others, () => place(item, index), { onRest: (el, r) => rest.set(el, plainRect(r)) });
    drag.items = getItems();
    drag.origin = origin();
    drag.rects = drag.items.map((el) => {
      if (el !== item) return rest.get(el) || plainRect(el.getBoundingClientRect());
      const r = el.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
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
      const vy2 = speed(drag.y, Math.max(0, r.top), Math.min(innerHeight, r.bottom));
      const vx = speed(drag.x, Math.max(0, r.left), Math.min(innerWidth, r.right));
      if (vy2) el.scrollTop += vy2;
      if (vx) el.scrollLeft += vx;
      if (vy2 || vx) return;
    }
    const vy = speed(drag.y, 0, innerHeight);
    if (vy) scrollBy(0, vy);
  }
  function onPointerMove(ev) {
    const state2 = drag || pending;
    if (!state2 || ev.pointerId !== state2.pointerId) return;
    state2.x = ev.clientX;
    state2.y = ev.clientY;
    if (drag) {
      if (ev.cancelable) ev.preventDefault();
      return;
    }
    const moved = Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY);
    if (pending.hold) {
      if (moved > TOUCH_SLOP) stopTracking();
    } else if (moved > MOUSE_THRESHOLD) {
      begin();
    }
  }
  function onPointerUp(ev) {
    const state2 = drag || pending;
    if (!state2 || ev.pointerId !== state2.pointerId) return;
    if (drag) finishDrag(false);
    else stopTracking();
  }
  function onPointerCancel(ev) {
    const state2 = drag || pending;
    if (!state2 || ev.pointerId !== state2.pointerId) return;
    if (drag) finishDrag(true);
    else stopTracking();
  }
  function onDragKey(ev) {
    if (drag && ev.key === "Escape") {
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
    removeEventListener("keydown", onDragKey, true);
    listEl.classList.remove("lf-sorting");
    root.classList.remove("lf-dragging");
    swallowClick = true;
    setTimeout(() => {
      swallowClick = false;
    }, 0);
    settle(d.item, fromTransform);
    if (cancelled) {
      say("cancelled", d.item, to);
      if (typeof opts.onCancel === "function") opts.onCancel({ index: to, item: d.item });
    } else if (from !== to) {
      say("sorted", d.item, to);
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
  function onTouchMove(ev) {
    if (drag && ev.cancelable) ev.preventDefault();
  }
  const onContextMenu = (ev) => {
    if (drag || pending && pending.hold) ev.preventDefault();
  };
  const onNativeDrag = (ev) => {
    if (drag || pending) ev.preventDefault();
  };
  const onSelectStart = (ev) => {
    if (drag) ev.preventDefault();
  };
  const kbBase = () => prefersReducedMotion() ? "" : `scale(${opts.liftScale})`;
  function pickUpKeyboard(item) {
    const items = getItems();
    const index = items.indexOf(item);
    kb = { item, startIndex: index, index, moving: false };
    item.classList.add("lf-lifted");
    listEl.classList.add("lf-sorting");
    const base = kbBase();
    if (base) {
      item.style.transform = base;
      animate(item, [{ transform: "none" }, { transform: base }], {
        duration: DURATION.quick,
        easing: EASE_SPRING_FALLBACK
      });
    }
    if (typeof opts.onStart === "function") opts.onStart({ index, item });
    say("pickedUp", item, index);
  }
  function moveKeyboard(index) {
    const items = getItems();
    const to = clampIndex(index, items.length);
    if (to === kb.index) return;
    const { item } = kb;
    kb.moving = true;
    const base = kb.cancelling ? "" : kbBase();
    if (kb.cancelling) item.style.transform = "";
    flip(items, () => place(item, to), { baseTransform: (el) => el === item ? base : "" });
    if (document.activeElement !== item) item.focus({ preventScroll: true });
    kb.moving = false;
    kb.index = to;
    if (typeof item.scrollIntoView === "function") item.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (!kb.cancelling) say("moved", item, to);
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
    const base = movedBack ? "" : kbBase();
    listEl.classList.remove("lf-sorting");
    settle(k.item, base);
    return k;
  }
  function dropKeyboard() {
    const k = endKeyboard(false);
    if (!k) return;
    const changed = k.index !== k.startIndex;
    say("dropped", k.item, k.index, { changed });
    if (changed) emitSort(k.item, k.startIndex, k.index);
  }
  function cancelKeyboard() {
    const k = endKeyboard(true);
    if (!k) return;
    say("cancelled", k.item, k.startIndex);
    if (typeof opts.onCancel === "function") opts.onCancel({ index: k.startIndex, item: k.item });
  }
  function onKeyDown(ev) {
    if (destroyed || opts.disabled || !opts.keyboard || drag) return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const item = ev.target;
    if (!(item instanceof Element) || item.parentElement !== listEl || !getItems().includes(item)) return;
    const space = ev.key === " " || ev.key === "Spacebar";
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
      case " ":
      case "Spacebar":
      case "Enter":
        ev.preventDefault();
        dropKeyboard();
        return;
      case "Escape":
        ev.preventDefault();
        ev.stopPropagation();
        cancelKeyboard();
        return;
      case "Tab":
        dropKeyboard();
        return;
      case "Home":
        ev.preventDefault();
        moveKeyboard(0);
        return;
      case "End":
        ev.preventDefault();
        moveKeyboard(items.length - 1);
        return;
      case "ArrowUp":
      case "ArrowDown": {
        const rects = items.map((el) => el.getBoundingClientRect());
        const axis = opts.axis === "auto" ? detectAxis(rects) : opts.axis;
        const jump = axis === "grid" ? countColumns(rects) : 1;
        step = ev.key === "ArrowUp" ? -jump : jump;
        break;
      }
      case "ArrowLeft":
        step = -1;
        break;
      case "ArrowRight":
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
    const k = kb;
    setTimeout(() => {
      if (kb === k && document.activeElement !== k.item) dropKeyboard();
    }, 0);
  }
  listEl.addEventListener("pointerdown", onPointerDown);
  listEl.addEventListener("touchmove", onTouchMove, { passive: false });
  listEl.addEventListener("contextmenu", onContextMenu);
  listEl.addEventListener("dragstart", onNativeDrag);
  listEl.addEventListener("keydown", onKeyDown);
  listEl.addEventListener("focusout", onFocusOut);
  listEl.addEventListener("click", onClickCapture, true);
  document.addEventListener("selectstart", onSelectStart);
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
      listEl.removeEventListener("pointerdown", onPointerDown);
      listEl.removeEventListener("touchmove", onTouchMove);
      listEl.removeEventListener("contextmenu", onContextMenu);
      listEl.removeEventListener("dragstart", onNativeDrag);
      listEl.removeEventListener("keydown", onKeyDown);
      listEl.removeEventListener("focusout", onFocusOut);
      listEl.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("selectstart", onSelectStart);
      removeEventListener("keydown", onDragKey, true);
      listEl.classList.remove("lf-sortable", "lf-sorting");
      root.classList.remove("lf-dragging");
      for (const item of prepared) {
        item.classList.remove("lf-item", "lf-lifted", "lf-settling");
        if ("lfTabindex" in item.dataset) item.removeAttribute("tabindex");
        if ("lfRoledesc" in item.dataset) item.removeAttribute("aria-roledescription");
        if ("lfDescribed" in item.dataset) item.removeAttribute("aria-describedby");
        delete item.dataset.lfTabindex;
        delete item.dataset.lfRoledesc;
        delete item.dataset.lfDescribed;
      }
      prepared.clear();
      if (help) help.remove();
    }
  };
}

// src/undo-toast.js
var current = null;
var regions2 = /* @__PURE__ */ new WeakMap();
function regionFor(container) {
  let region2 = regions2.get(container);
  if (region2 && region2.isConnected) return region2;
  region2 = document.createElement("div");
  region2.className = "lf-toast-region";
  region2.setAttribute("role", "status");
  region2.setAttribute("aria-live", "polite");
  region2.setAttribute("aria-atomic", "true");
  container.appendChild(region2);
  regions2.set(container, region2);
  return region2;
}
var isEditable = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ""));
function undoToast(message, options = {}) {
  const {
    onUndo,
    onDismiss,
    duration = 6e3,
    undoLabel = "Undo",
    shortcut = true,
    container = document.body,
    returnFocus
  } = options;
  if (current) current.close("replaced", true);
  const region2 = regionFor(container);
  const el = document.createElement("div");
  el.className = "lf-toast";
  const text = document.createElement("span");
  text.className = "lf-toast-message";
  if (message instanceof Node) text.appendChild(message);
  else text.textContent = String(message);
  el.appendChild(text);
  let button = null;
  if (typeof onUndo === "function") {
    button = document.createElement("button");
    button.type = "button";
    button.className = "lf-toast-undo";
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
    timer = setTimeout(() => close("timeout"), remaining);
  };
  const pause = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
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
  const onVisibility = () => document.hidden ? pause() : run();
  const onKey = (ev) => {
    if (closed) return;
    const z = (ev.key === "z" || ev.key === "Z") && (ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey;
    if (z && shortcut && button && !isEditable(ev.target)) {
      ev.preventDefault();
      undo();
    } else if (ev.key === "Escape" && el.contains(document.activeElement)) {
      ev.preventDefault();
      close("dismiss");
    }
  };
  function close(reason, instant = false) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    timer = 0;
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("visibilitychange", onVisibility);
    if (current === handle) current = null;
    const hadFocus = el.contains(document.activeElement);
    const remove = () => el.remove();
    if (instant || prefersReducedMotion()) {
      remove();
    } else {
      el.style.pointerEvents = "none";
      const out = animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: DURATION.quick, easing: "ease-out", fill: "forwards" });
      if (out) settled(out).then(remove);
      else remove();
    }
    if (hadFocus && returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    if (typeof onDismiss === "function") onDismiss(reason);
  }
  function undo() {
    if (closed || !button) return;
    close("undo");
    onUndo();
  }
  if (button) button.addEventListener("click", undo);
  el.addEventListener("pointerenter", hold);
  el.addEventListener("pointerleave", release);
  el.addEventListener("focusin", hold);
  el.addEventListener("focusout", release);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("visibilitychange", onVisibility);
  const handle = { el, close, dismiss: () => close("dismiss"), undo };
  current = handle;
  region2.replaceChildren(el);
  if (!prefersReducedMotion()) {
    animate(
      el,
      [
        { opacity: 0, transform: "translate3d(0, 12px, 0)" },
        { opacity: 1, transform: "none" }
      ],
      { duration: DURATION.flow, easing: EASE_OUT }
    );
  }
  run();
  return { el, dismiss: handle.dismiss, undo };
}

// src/number.js
function interpolateNumber(from, to, t) {
  if (t <= 0) return from;
  if (t >= 1) return to;
  return lerp(from, to, t);
}
function createNumberFormatter(options = {}) {
  const { locale, format, ...intl } = options;
  if (typeof format === "function") return (value) => String(format(value));
  if (intl.currency && !intl.style) intl.style = "currency";
  const formatter = new Intl.NumberFormat(locale, intl);
  return (value) => formatter.format(Object.is(value, -0) ? 0 : value);
}
function pickFormatOptions(options = {}) {
  const { duration, from, easing, onUpdate, reducedMotion, ...rest } = options;
  return rest;
}

// src/morph-number.js
var state = /* @__PURE__ */ new WeakMap();
function morphNumber(el, to, options = {}) {
  const { duration = DURATION.morph, easing = easeOutCubic, onUpdate } = options;
  const format = createNumberFormatter(pickFormatOptions(options));
  const target = Number(to);
  const previous = state.get(el);
  if (previous) previous.stop();
  let from = options.from;
  if (from === void 0 && previous) from = previous.value;
  if (from === void 0 && el.dataset && el.dataset.lfValue !== void 0) from = Number(el.dataset.lfValue);
  if (from === void 0 || Number.isNaN(Number(from))) from = target;
  from = Number(from);
  el.classList.add("lf-number");
  if (!el.style.fontVariantNumeric) el.style.fontVariantNumeric = "tabular-nums";
  let raf = 0;
  let resolve;
  const finished = new Promise((r) => resolve = r);
  const record = { value: from, stop: () => {
  } };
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
  const canAnimate = typeof requestAnimationFrame === "function";
  if (!canAnimate || prefersReducedMotion() || duration <= 0 || from === target) {
    show(target);
    end();
    return { finished, cancel() {
    } };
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
    }
  };
}

// src/paths.js
var round = (n) => Math.round(n * 100) / 100;
function normalisePoints(points) {
  if (!points) return [];
  return Array.from(points, (p) => Array.isArray(p) ? { x: +p[0], y: +p[1] } : { x: +p.x, y: +p.y });
}
function isMonotonicX(points) {
  for (let i = 1; i < points.length; i++) {
    if (!(points[i].x > points[i - 1].x)) return false;
  }
  return true;
}
function monotoneTangents(points) {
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
function sampler(points, curve = "linear") {
  const n = points.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => points[0].y;
  const tangents = curve === "smooth" ? monotoneTangents(points) : null;
  return (x) => {
    if (x <= points[0].x) return points[0].y;
    if (x >= points[n - 1].x) return points[n - 1].y;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = lo + hi >> 1;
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
    return (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * h * tangents[lo] + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * h * tangents[hi];
  };
}
function paramsOf(points) {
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
function mergeParams(...lists) {
  const all = lists.flat().concat([0, 1]).sort((a, b) => a - b);
  const out = [];
  for (const u of all) {
    if (out.length === 0 || u - out[out.length - 1] > 1e-6) out.push(u);
  }
  return out;
}
function resample(points, params, curve = "linear") {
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
function alignLines(fromPoints, toPoints, { curve = "linear", density = 48 } = {}) {
  const a = normalisePoints(fromPoints);
  const b = normalisePoints(toPoints);
  if (a.length === 0 || b.length === 0) return { from: a.length ? a : b, to: b.length ? b : a };
  const lists = [paramsOf(a), paramsOf(b)];
  if (curve === "smooth") {
    const dense = Array.from({ length: density + 1 }, (_, i) => i / density);
    lists.push(dense);
  }
  const params = mergeParams(...lists);
  return { from: resample(a, params, curve), to: resample(b, params, curve) };
}
function mixPoints(from, to, t) {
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
function linePath(points, { curve = "linear", baseline } = {}) {
  const pts = normalisePoints(points);
  if (pts.length === 0) return "";
  let d = `M${round(pts[0].x)},${round(pts[0].y)}`;
  if (pts.length === 1) return closeArea(`${d} L${round(pts[0].x)},${round(pts[0].y)}`, pts, baseline);
  if (curve === "smooth" && isMonotonicX(pts)) {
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
function barLayout(values, { max, gap = 0.3 } = {}) {
  const list = Array.from(values, Number);
  const n = list.length;
  if (n === 0) return [];
  const top = max > 0 ? max : Math.max(...list, 0) || 1;
  const slot = 1 / n;
  const w = slot * (1 - Math.min(0.9, Math.max(0, gap)));
  return list.map((v, i) => ({
    x: i * slot + (slot - w) / 2,
    w,
    h: Math.min(1, Math.max(0, v / top))
  }));
}
function alignBars(from, to) {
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
function mixBars(from, to, t) {
  return from.map((f, i) => ({
    x: lerp(f.x, to[i].x, t),
    w: lerp(f.w, to[i].w, t),
    h: lerp(f.h, to[i].h, t)
  }));
}

// src/morph-path.js
var lines = /* @__PURE__ */ new WeakMap();
function tween(duration, easing, onFrame, onEnd) {
  let raf = 0;
  let start = 0;
  let resolve;
  const finished = new Promise((r) => resolve = r);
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
    }
  };
}
var canTween = () => typeof requestAnimationFrame === "function" && !prefersReducedMotion();
function morphPath(pathEl, toPoints, options = {}) {
  const { duration = DURATION.morph, curve = "linear", baseline, easing = easeInOutCubic } = options;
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
    pathEl.setAttribute("d", finalD);
  };
  if (!startPoints || startPoints.length === 0 || target.length === 0 || duration <= 0 || !canTween()) {
    finish();
    return { finished: Promise.resolve(), cancel() {
    } };
  }
  const { from, to } = alignLines(startPoints, target, { curve });
  record.points = from;
  const run = tween(
    duration,
    easing,
    (t) => {
      const mixed = mixPoints(from, to, t);
      record.points = mixed;
      pathEl.setAttribute("d", linePath(mixed, { baseline }));
    },
    finish
  );
  record.run = run;
  return { finished: run.finished, cancel: run.cancel };
}
var bars = /* @__PURE__ */ new WeakMap();
function paintBar(el, bar) {
  el.style.transform = `translateX(${(bar.x * 100).toFixed(3)}%) scale(${bar.w.toFixed(5)}, ${Math.max(bar.h, 1e-4).toFixed(5)})`;
  el.style.opacity = bar.w <= 5e-4 ? "0" : "";
}
function morphBars(container, values, options = {}) {
  const { max, gap = 0.3, duration = DURATION.morph, label, easing = easeInOutCubic } = options;
  const target = barLayout(values, { max, gap });
  const previous = bars.get(container);
  if (previous && previous.run) previous.run.stop();
  const current2 = previous ? previous.layout : [];
  container.classList.add("lf-bars");
  if (getComputedStyle(container).position === "static") container.style.position = "relative";
  if (label !== void 0) {
    container.setAttribute("role", "img");
    container.setAttribute("aria-label", label);
  }
  const { from, to } = alignBars(current2, target);
  let els = Array.from(container.querySelectorAll(":scope > .lf-bar"));
  while (els.length < from.length) {
    const el = document.createElement("span");
    el.className = "lf-bar";
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = "position:absolute;inset:0;transform-origin:0 100%;";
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
    return { finished: Promise.resolve(), cancel() {
    } };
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
    finish
  );
  record.run = run;
  return { finished: run.finished, cancel: run.cancel };
}

// src/stagger.js
function toList2(elements) {
  if (!elements) return [];
  if (typeof elements === "string") return Array.from(document.querySelectorAll(elements));
  if (typeof Element !== "undefined" && elements instanceof Element) return Array.from(elements.children);
  return Array.from(elements).filter(Boolean);
}
function stagger(elements, options = {}) {
  const { each = 45, duration = DURATION.enter, distance = 12, maxTotal = 700, easing = EASE_OUT } = options;
  const list = toList2(elements);
  if (list.length === 0 || prefersReducedMotion()) {
    return { finished: Promise.resolve(), cancel() {
    } };
  }
  const delays = staggerDelays(list.length, { each, duration, maxTotal });
  const animations = list.map(
    (el, i) => animate(
      el,
      [
        { opacity: 0, transform: `translate3d(0, ${distance}px, 0)` },
        { opacity: 1, transform: "none" }
      ],
      // 'backwards' keeps each element hidden while it waits its turn and
      // leaves no styles behind afterwards.
      { duration, delay: delays[i], easing, fill: "backwards" }
    )
  ).filter(Boolean);
  return {
    finished: Promise.all(animations.map(settled)).then(() => {
    }),
    cancel() {
      for (const a of animations) a.cancel();
    }
  };
}

// src/flow.js
function supportsViewTransitions() {
  return typeof document !== "undefined" && typeof document.startViewTransition === "function";
}
var active = 0;
async function flow(update) {
  if (typeof update !== "function") throw new TypeError("flow(update): update must be a function");
  if (!supportsViewTransitions() || prefersReducedMotion() || document.visibilityState === "hidden") {
    await update();
    return false;
  }
  const root = document.documentElement;
  root.classList.add("lf-flowing");
  active++;
  let transition;
  try {
    transition = document.startViewTransition(() => update());
  } catch {
    active--;
    if (active === 0) root.classList.remove("lf-flowing");
    await update();
    return false;
  }
  let animated = true;
  transition.ready.catch(() => {
    animated = false;
  });
  try {
    await transition.updateCallbackDone;
    await transition.finished.catch(() => {
    });
  } finally {
    active--;
    if (active === 0) root.classList.remove("lf-flowing");
  }
  return animated;
}
export {
  DURATION,
  EASE_OUT,
  SPRING_PRESETS,
  alignLines,
  announce,
  barLayout,
  cancelFlip,
  clampIndex,
  createNumberFormatter,
  detectAxis,
  easeInOutCubic,
  easeOutCubic,
  flip,
  flow,
  interpolateNumber,
  linePath,
  mixPoints,
  morphBars,
  morphNumber,
  morphPath,
  moveItem,
  prefersReducedMotion,
  resample,
  setReducedMotion,
  sortable,
  spring,
  stagger,
  staggerDelays,
  supportsViewTransitions,
  targetIndex,
  undoToast
};
