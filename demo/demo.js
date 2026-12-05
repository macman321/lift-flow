// Demo for lift-flow. All data below is invented for the demo.
import {
  announce,
  flip,
  flow,
  linePath,
  morphBars,
  morphNumber,
  morphPath,
  moveItem,
  prefersReducedMotion,
  setReducedMotion,
  sortable,
  stagger,
  undoToast,
} from '../dist/lift-flow.js';

const LOCALE = 'en-US';
const BUDGET = 1800;
const money = { locale: LOCALE, currency: 'USD' };

const ICONS = {
  Travel:
    '<rect x="5" y="3.5" width="14" height="13" rx="3"/><path d="M5 10.5h14M9 20l1.5-3.5M15 20l-1.5-3.5"/><circle cx="9" cy="13.6" r=".6"/><circle cx="15" cy="13.6" r=".6"/>',
  Food: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M12 3.5v2.5"/>',
  Venue: '<rect x="4.5" y="4" width="15" height="16" rx="2"/><path d="M10 20v-4h4v4M8.5 8h2M13.5 8h2M8.5 12h2M13.5 12h2"/>',
  Supplies: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5z"/><path d="M14 3.5v4h4M9 12h6M9 16h4"/>',
  Fees: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  Gear: '<rect x="3.5" y="5" width="17" height="11" rx="2"/><path d="M9 20h6M12 16v4"/>',
};
const ICON_REMOVE = '<path d="M5 7h14M10 7V5h4v2M7 7l.8 11a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7M10.5 11v5M13.5 11v5"/>';

const START = [
  { id: 'train', title: 'Train tickets', category: 'Travel', amount: 184 },
  { id: 'lunch', title: 'Team lunch', category: 'Food', amount: 96.4 },
  { id: 'room', title: 'Workshop room', category: 'Venue', amount: 420 },
  { id: 'print', title: 'Printing', category: 'Supplies', amount: 38.25 },
  { id: 'speaker', title: 'Guest speaker', category: 'Fees', amount: 350 },
  { id: 'coffee', title: 'Coffee and pastries', category: 'Food', amount: 54.8 },
  { id: 'projector', title: 'Projector hire', category: 'Gear', amount: 75 },
  { id: 'taxi', title: 'Taxi to station', category: 'Travel', amount: 27.5 },
];
const EXTRAS = [
  { title: 'Sticky notes', category: 'Supplies', amount: 12.6 },
  { title: 'Bus passes', category: 'Travel', amount: 44 },
  { title: 'Fruit basket', category: 'Food', amount: 31.9 },
  { title: 'Extension leads', category: 'Gear', amount: 22.75 },
];

const RANGES = {
  week: {
    line: [120, 86, 240, 64, 310, 152, 98],
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    bars: [310, 240, 420, 100],
    barLabels: ['Travel', 'Food', 'Venue', 'Gear'],
    change: 0.08,
    caption: '7 daily points',
  },
  month: {
    line: [980, 1340, 760, 1070],
    labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4'],
    bars: [1120, 830, 1260, 500, 240, 200],
    barLabels: ['Travel', 'Food', 'Venue', 'Fees', 'Supplies', 'Gear'],
    change: -0.03,
    caption: '4 weekly points',
  },
  quarter: {
    line: [620, 880, 540, 990, 1210, 760, 1430, 1180, 940, 980, 1340, 760, 1070],
    labels: ['Wk 1', 'Wk 4', 'Wk 7', 'Wk 10', 'Wk 13'],
    bars: [3600, 2500, 3900, 1700, 1000],
    barLabels: ['Travel', 'Food', 'Venue', 'Fees', 'Other'],
    change: 0.12,
    caption: '13 weekly points',
  },
};

const $ = (id) => document.getElementById(id);
const board = $('board');
const state = { items: START.map((x) => ({ ...x })), extra: 0, view: 'board', range: 'week' };

// A small hook so the page can be inspected and tested from the console.
window.liftFlowDemo = { events: [], order: () => state.items.map((x) => x.id), state };

function logEvent(text, detail) {
  window.liftFlowDemo.events.push({ text, ...detail });
  $('event').textContent = text;
}

// ---- cards ---------------------------------------------------------------------

function cardFor(item) {
  const li = document.createElement('li');
  li.className = 'card';
  li.dataset.id = item.id;
  li.setAttribute('aria-label', `${item.title}, ${item.category}, ${formatMoney(item.amount)}`);
  // A name per card lets flow() move each one between the Board and List layouts.
  li.style.viewTransitionName = `card-${item.id}`;
  li.innerHTML = `
    <span class="card-icon"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[item.category] || ICONS.Supplies}</svg></span>
    <span class="card-title"></span>
    <span class="card-category"></span>
    <span class="card-amount"></span>
    <button class="card-remove" type="button"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON_REMOVE}</svg></button>`;
  li.querySelector('.card-title').textContent = item.title;
  li.querySelector('.card-category').textContent = item.category;
  li.querySelector('.card-amount').textContent = formatMoney(item.amount);
  li.querySelector('.card-remove').setAttribute('aria-label', `Remove ${item.title}`);
  return li;
}

function formatMoney(value) {
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD' }).format(value);
}

function renderBoard() {
  board.replaceChildren(...state.items.map(cardFor));
  $('empty').hidden = state.items.length > 0;
}

function updateTotals({ from } = {}) {
  const total = state.items.reduce((sum, x) => sum + x.amount, 0);
  morphNumber($('kpi-total'), total, { ...money, from });
  morphNumber($('kpi-budget'), total / BUDGET, { locale: LOCALE, style: 'percent', from });
  morphNumber($('kpi-count'), state.items.length, { locale: LOCALE, maximumFractionDigits: 0, from });
  $('empty').hidden = state.items.length > 0;
}

const cardEl = (id) => board.querySelector(`[data-id="${id}"]`);

const sorter = sortable(board, {
  label: (el) => el.querySelector('.card-title').textContent,
  onSort({ from, to, item }) {
    state.items = moveItem(state.items, from, to);
    const title = item.querySelector('.card-title').textContent;
    logEvent(`onSort({ from: ${from}, to: ${to} })  ${title}`, { type: 'sort', from, to, id: item.dataset.id });
    undoToast(`Moved ${title} to position ${to + 1}`, {
      returnFocus: item,
      onUndo() {
        state.items = moveItem(state.items, to, from);
        sorter.move(to, from);
        logEvent(`undo sort: back to position ${from + 1}`, { type: 'undo-sort', from: to, to: from });
        announce(`${title} is back at position ${from + 1}.`);
      },
    });
  },
});

async function removeItem(id) {
  const index = state.items.findIndex((x) => x.id === id);
  if (index < 0) return;
  const [item] = state.items.splice(index, 1);
  const el = cardEl(id);
  updateTotals();
  logEvent(`removed ${item.title}`, { type: 'remove', id });

  if (el) {
    if (!prefersReducedMotion()) {
      el.style.pointerEvents = 'none';
      await el
        .animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96)' }], {
          duration: 150,
          easing: 'ease-out',
          fill: 'forwards',
        })
        .finished.catch(() => {});
    }
    // The rest of the list closes the gap instead of jumping.
    flip(board, () => el.remove());
  }

  undoToast(`Removed ${item.title}`, {
    onUndo() {
      const at = Math.min(index, state.items.length);
      state.items.splice(at, 0, item);
      const restored = cardFor(item);
      flip(board, () => board.insertBefore(restored, board.children[at] || null));
      appear(restored);
      updateTotals();
      logEvent(`undo remove: ${item.title} restored`, { type: 'undo-remove', id });
      announce(`${item.title} restored.`);
      restored.focus({ preventScroll: true });
    },
  });
}

function appear(el) {
  if (prefersReducedMotion()) return;
  el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], {
    duration: 220,
    easing: 'cubic-bezier(.2,.8,.2,1)',
  });
}

board.addEventListener('click', (ev) => {
  const button = ev.target.closest('.card-remove');
  if (button) removeItem(button.closest('.card').dataset.id);
});

$('add').addEventListener('click', () => {
  const template = EXTRAS[state.extra % EXTRAS.length];
  const item = { ...template, id: `extra-${state.extra++}` };
  state.items.unshift(item);
  const el = cardFor(item);
  flip(board, () => board.prepend(el));
  appear(el);
  updateTotals();
  logEvent(`added ${item.title}`, { type: 'add', id: item.id });
  announce(`${item.title} added.`);
});

$('reset').addEventListener('click', () => {
  state.items = START.map((x) => ({ ...x }));
  state.extra = 0;
  renderBoard();
  stagger(board.children);
  updateTotals();
  logEvent('board reset', { type: 'reset' });
  announce('Board reset.');
});

// ---- Board / List layout: flow() ---------------------------------------------------

for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    const view = button.dataset.view;
    if (view === state.view) return;
    state.view = view;
    flow(() => {
      board.classList.toggle('is-list', view === 'list');
      for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b === button));
    });
    logEvent(`flow(): layout changed to ${view}`, { type: 'view', view });
  });
}

// ---- charts -------------------------------------------------------------------------

const W = 600;
const H = 160;
const TOP = 20;
const BOTTOM = 158;

function linePoints(values) {
  const max = Math.max(...values) * 1.08;
  return values.map((v, i) => [values.length === 1 ? W / 2 : (i / (values.length - 1)) * W, BOTTOM - (v / max) * (BOTTOM - TOP)]);
}

function showRange(name, { instant = false } = {}) {
  const data = RANGES[name];
  state.range = name;
  for (const b of document.querySelectorAll('[data-range]')) b.setAttribute('aria-pressed', String(b.dataset.range === name));

  const points = linePoints(data.line);
  const duration = instant ? 0 : undefined;
  morphPath($('line'), points, { curve: 'smooth', duration });
  morphPath($('area'), points, { curve: 'smooth', baseline: H, duration });
  morphBars($('bars'), data.bars, {
    duration,
    gap: 0.35,
    max: Math.max(...data.bars) * 1.08,
    label: `Spend by category: ${data.barLabels.map((l, i) => `${l} ${formatMoney(data.bars[i])}`).join(', ')}`,
  });

  const total = data.line.reduce((a, b) => a + b, 0);
  morphNumber($('trend-total'), total, { locale: LOCALE, currency: 'USD', maximumFractionDigits: 0, duration });
  morphNumber($('trend-change'), data.change, {
    locale: LOCALE,
    style: 'percent',
    signDisplay: 'exceptZero',
    duration,
  });

  $('line-axis').replaceChildren(...data.labels.map(span));
  $('bars-axis').replaceChildren(...data.barLabels.map(span));
  $('line-caption').textContent = data.caption;
  $('line-desc').textContent = `Line chart of spend, ${data.caption}, total ${formatMoney(total)}.`;
}

function span(text) {
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}

for (const button of document.querySelectorAll('[data-range]')) {
  button.addEventListener('click', () => {
    if (button.dataset.range === state.range) return;
    showRange(button.dataset.range);
    logEvent(`morphPath(): ${RANGES[button.dataset.range].caption}`, { type: 'range', range: button.dataset.range });
  });
}

// ---- theme and motion switches --------------------------------------------------------

const themeToggle = $('theme-toggle');
const currentTheme = () =>
  document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const labelTheme = () => themeToggle.setAttribute('aria-label', `Switch to ${currentTheme() === 'dark' ? 'light' : 'dark'} theme`);
themeToggle.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  flow(() => {
    document.documentElement.dataset.theme = next;
    labelTheme();
  });
  try {
    localStorage.setItem('lf-demo-theme', next);
  } catch {}
});
labelTheme();

const motionSwitch = $('motion-switch');
function syncMotionSwitch() {
  motionSwitch.setAttribute('aria-checked', String(prefersReducedMotion()));
}
motionSwitch.addEventListener('click', () => {
  // Follow the device again when the switch matches it; otherwise override.
  const next = !prefersReducedMotion();
  const device = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setReducedMotion(next === device ? null : next);
  syncMotionSwitch();
  announce(next ? 'Motion reduced.' : 'Motion on.');
});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', syncMotionSwitch);
syncMotionSwitch();

// ---- first paint ---------------------------------------------------------------------

renderBoard();
// Draw the charts straight away, then let the numbers count up as the view arrives.
$('line').setAttribute('d', linePath(linePoints(RANGES.week.line), { curve: 'smooth' }));
showRange('week', { instant: true });
updateTotals({ from: 0 });
stagger(document.querySelectorAll('[data-enter]'));
stagger(board.children, { each: 30 });
document.documentElement.dataset.ready = 'true';
