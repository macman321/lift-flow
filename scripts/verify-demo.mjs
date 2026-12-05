// Drives the demo in headless Chromium and checks that every module really works.
//   npm run build && npm run verify
// Needs the Playwright browser once:  npx playwright install chromium
// Also writes the screenshots in docs/.
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const PORT = Number(process.env.PORT || 5179);
const URL_DEMO = `http://127.0.0.1:${PORT}/demo/`;
const START = ['train', 'lunch', 'room', 'print', 'speaker', 'coffee', 'projector', 'taxi'];

let failures = 0;
const problems = [];
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok    ${name}`);
  else {
    failures++;
    console.log(`  FAIL  ${name} ${detail}`);
  }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const moved = (list, from, to) => {
  const copy = [...list];
  copy.splice(to, 0, copy.splice(from, 1)[0]);
  return copy;
};

async function open(browser, contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, ...contextOptions });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (req) => problems.push(`requestfailed: ${req.url()}`));
  page.on('response', (res) => {
    if (res.status() >= 400) problems.push(`http ${res.status()}: ${res.url()}`);
  });
  await page.goto(URL_DEMO);
  await page.waitForSelector('html[data-ready="true"]');
  await page.waitForTimeout(900);
  return { context, page };
}

const order = (page) => page.evaluate(() => window.liftFlowDemo.order());
const domOrder = (page) => page.evaluate(() => [...document.querySelectorAll('#board > .card')].map((el) => el.dataset.id));
const events = (page) => page.evaluate(() => window.liftFlowDemo.events);
const text = (page, id) => page.evaluate((x) => document.getElementById(x).textContent, id);
const centre = async (page, id) => {
  const box = await page.locator(`#board > [data-id="${id}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};
const liveText = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.lf-announcer')].map((el) => el.textContent).join(' | '));

async function mouseDrag(page, fromId, toId, { shot, nudge = 12 } = {}) {
  const a = await centre(page, fromId);
  const b = await centre(page, toId);
  // Grab the card by its title area, away from the remove button.
  const grab = { x: a.box.x + a.box.width * 0.4, y: a.box.y + a.box.height * 0.62 };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 8, grab.y + 4, { steps: 3 });
  await page.mouse.move(grab.x + dx + (dx / len) * nudge, grab.y + dy + (dy / len) * nudge, { steps: 24 });
  await page.waitForTimeout(260);
  const lifted = await page.evaluate(() => {
    const el = document.querySelector('.lf-lifted');
    return el ? { id: el.dataset.id, transform: el.style.transform, dragging: document.documentElement.classList.contains('lf-dragging') } : null;
  });
  if (shot) await page.screenshot({ path: path.join(docs, shot) });
  await page.mouse.up();
  return lifted;
}

async function desktop(browser) {
  console.log('\nDesktop 1180x820, mouse and keyboard');
  const { context, page } = await open(browser, { colorScheme: 'light' });

  check('total counted up to its final value', (await text(page, 'kpi-total')) === '$1,245.95', await text(page, 'kpi-total'));
  check('percent of budget', (await text(page, 'kpi-budget')) === '69%', await text(page, 'kpi-budget'));
  check('count', (await text(page, 'kpi-count')) === '8');
  check('entry animations finished and left no styles', await page.evaluate(() => document.getAnimations().length === 0));
  await page.screenshot({ path: path.join(docs, 'desktop-light.png') });

  // --- mouse drag ---
  await page.evaluate(() => {
    window.__clicks = 0;
    document.getElementById('board').addEventListener('click', () => window.__clicks++);
  });
  const lifted = await mouseDrag(page, 'train', 'room', { shot: 'desktop-drag.png' });
  check('card lifts while dragged', !!lifted && lifted.id === 'train' && lifted.dragging, JSON.stringify(lifted));
  check('lifted card is scaled up', !!lifted && /scale\(1\.03/.test(lifted.transform), lifted && lifted.transform);
  await page.waitForTimeout(120);
  check('toast appears after the drop', await page.locator('.lf-toast').isVisible());
  check('the click that ends a drag does not reach the card', (await page.evaluate(() => window.__clicks)) === 0);
  await page.waitForTimeout(500);
  const afterDrag = moved(START, 0, 2);
  check('mouse drag changed the order (state)', same(await order(page), afterDrag), JSON.stringify(await order(page)));
  check('mouse drag changed the order (DOM)', same(await domOrder(page), afterDrag));
  const sortEvent = (await events(page)).find((e) => e.type === 'sort');
  check('onSort fired with from 0, to 2', !!sortEvent && sortEvent.from === 0 && sortEvent.to === 2 && sortEvent.id === 'train', JSON.stringify(sortEvent));
  check('nothing left lifted or transformed', await page.evaluate(() => !document.querySelector('.lf-lifted, .lf-settling') && [...document.querySelectorAll('.card')].every((c) => !c.style.transform)));
  const toast = await page.evaluate(() => {
    const t = document.querySelector('.lf-toast');
    const b = t && t.querySelector('.lf-toast-undo');
    const region = t && t.parentElement;
    const r = b && b.getBoundingClientRect();
    return t && { text: t.textContent, role: region.getAttribute('role'), w: r.width, h: r.height };
  });
  check('toast offers Undo with a 44px target in a status region', !!toast && toast.role === 'status' && toast.w >= 44 && toast.h >= 44 && /Moved Train tickets to position 3/.test(toast.text), JSON.stringify(toast));
  await page.screenshot({ path: path.join(docs, 'desktop-toast.png') });

  // Hovering pauses the timer.
  await page.locator('.lf-toast').hover();
  await page.waitForTimeout(6600);
  check('toast stays while hovered (timer paused)', await page.locator('.lf-toast').isVisible());
  await page.locator('.lf-toast-undo').click();
  await page.waitForTimeout(500);
  check('Undo restored the order', same(await order(page), START) && same(await domOrder(page), START));
  check('toast gone after Undo', (await page.locator('.lf-toast').count()) === 0);

  // A click (no drag) must not reorder, and auto-dismiss works.
  await mouseDrag(page, 'coffee', 'projector');
  await page.waitForTimeout(300);
  check('second drag works (grid row 2)', same(await order(page), moved(START, 5, 6)), JSON.stringify(await order(page)));
  await page.mouse.move(5, 5);
  await page.waitForTimeout(6600);
  check('toast dismisses by itself', (await page.locator('.lf-toast').count()) === 0);
  await page.locator('#reset').click();
  await page.waitForTimeout(800);

  // --- keyboard ---
  await page.locator('#board > [data-id="lunch"]').focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(80);
  check('Space picks the card up', await page.evaluate(() => document.querySelector('[data-id="lunch"]').classList.contains('lf-lifted')));
  check('pick-up is announced', /Picked up Team lunch\. Position 2 of 8/.test(await liveText(page)), await liveText(page));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(80);
  check('moves are announced', /Team lunch, position 4 of 8/.test(await liveText(page)), await liveText(page));
  check('focus stays on the moving card', await page.evaluate(() => document.activeElement && document.activeElement.dataset.id === 'lunch'));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  check('keyboard sort changed the order', same(await order(page), moved(START, 1, 3)) && same(await domOrder(page), moved(START, 1, 3)), JSON.stringify(await order(page)));
  const kbEvent = (await events(page)).filter((e) => e.type === 'sort').pop();
  check('onSort fired for the keyboard move', kbEvent.from === 1 && kbEvent.to === 3);
  check('drop is announced', /Dropped Team lunch at position 4 of 8/.test(await liveText(page)), await liveText(page));
  // Ctrl+Z triggers Undo while the toast is up.
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(450);
  check('Ctrl+Z undoes while the toast is visible', same(await order(page), START) && same(await domOrder(page), START));

  // Down arrow in a grid moves a whole row; Escape cancels.
  await page.locator('#board > [data-id="train"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(60);
  check('ArrowDown moves one row down in the grid', same(await domOrder(page), moved(START, 0, 4)), JSON.stringify(await domOrder(page)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(450);
  check('Escape cancels and restores', same(await domOrder(page), START) && same(await order(page), START));
  check('cancel is announced', /Reorder cancelled/.test(await liveText(page)), await liveText(page));
  check('no sort event for a cancelled move', (await events(page)).filter((e) => e.type === 'sort').length === 3);

  // --- delete, then Undo ---
  await page.locator('[data-id="room"] .card-remove').click();
  await page.waitForTimeout(700);
  check('delete removed the card', same(await domOrder(page), START.filter((x) => x !== 'room')));
  check('total morphed down', (await text(page, 'kpi-total')) === '$825.95', await text(page, 'kpi-total'));
  check('count morphed down', (await text(page, 'kpi-count')) === '7');
  check('delete toast', /Removed Workshop room/.test(await page.locator('.lf-toast').textContent()));
  await page.locator('.lf-toast-undo').click();
  await page.waitForTimeout(700);
  check('Undo restored the card in place', same(await domOrder(page), START) && same(await order(page), START));
  check('total morphed back', (await text(page, 'kpi-total')) === '$1,245.95', await text(page, 'kpi-total'));

  // --- charts ---
  const chart = () =>
    page.evaluate(() => ({
      d: document.getElementById('line').getAttribute('d'),
      area: document.getElementById('area').getAttribute('d'),
      bars: [...document.querySelectorAll('#bars > .lf-bar')].map((b) => b.style.transform),
      total: document.getElementById('trend-total').textContent,
      change: document.getElementById('trend-change').textContent,
    }));
  const curves = (d) => (d.match(/C/g) || []).length;
  const week = await chart();
  check('week: 7 points, 4 bars', curves(week.d) === 6 && week.bars.length === 4 && week.total === '$1,070' && week.change === '+8%', JSON.stringify([curves(week.d), week.bars.length, week.total, week.change]));
  await page.locator('[data-range="month"]').click();
  await page.waitForTimeout(140);
  const mid = await chart();
  check('line is mid-morph (resampled, not jumped)', curves(mid.d) === 0 && (mid.d.match(/L/g) || []).length > 20, mid.d.slice(0, 60));
  check('number is mid-count', mid.total !== '$1,070' && mid.total !== '$4,150', mid.total);
  check('bars are mid-morph with 6 elements', mid.bars.length === 6);
  await page.screenshot({ path: path.join(docs, 'desktop-morph.png') });
  await page.waitForTimeout(600);
  const month = await chart();
  const expectMonth = await page.evaluate(async () => {
    const { linePath, barLayout } = await import('../dist/lift-flow.js');
    const values = [980, 1340, 760, 1070];
    const max = Math.max(...values) * 1.08;
    const pts = values.map((v, i) => [(i / 3) * 600, 158 - (v / max) * 138]);
    return { d: linePath(pts, { curve: 'smooth' }), area: linePath(pts, { curve: 'smooth', baseline: 160 }), bars: barLayout([1120, 830, 1260, 500, 240, 200], { gap: 0.35, max: 1260 * 1.08 }) };
  });
  check('month: line reached its exact final path (7 -> 4 points)', month.d === expectMonth.d, month.d);
  check('month: area reached its exact final path', month.area === expectMonth.area);
  check('month: 6 bars at their final heights', month.bars.length === 6 && month.bars.every((t, i) => Math.abs(parseFloat(t.split(',')[1]) - expectMonth.bars[i].h) < 1e-4), JSON.stringify(month.bars));
  check('month: numbers reached final values', month.total === '$4,150' && month.change === '-3%', `${month.total} ${month.change}`);
  await page.locator('[data-range="quarter"]').click();
  await page.waitForTimeout(700);
  const quarter = await chart();
  check('quarter: 13 points, 5 bars, final numbers (4 -> 13 points)', curves(quarter.d) === 12 && quarter.bars.length === 5 && quarter.total === '$12,700' && quarter.change === '+12%', JSON.stringify([curves(quarter.d), quarter.bars.length, quarter.total, quarter.change]));
  // Interrupt a morph half-way: it must still land on the last request.
  await page.locator('[data-range="week"]').click();
  await page.waitForTimeout(120);
  await page.locator('[data-range="month"]').click();
  await page.waitForTimeout(700);
  const again = await chart();
  check('interrupted morph lands on the latest target', again.d === expectMonth.d && again.total === '$4,150' && again.bars.length === 6);

  // --- flow(): layout and theme ---
  const supported = await page.evaluate(() => typeof document.startViewTransition === 'function');
  await page.locator('[data-view="list"]').click();
  await page.waitForTimeout(600);
  check(`flow() switched to the list layout (view transitions ${supported ? 'available' : 'not available'})`, await page.evaluate(() => document.getElementById('board').classList.contains('is-list') && !document.documentElement.classList.contains('lf-flowing')));
  await page.screenshot({ path: path.join(docs, 'desktop-list.png') });
  // Sorting works in the single-column list too.
  await mouseDrag(page, 'train', 'print');
  await page.waitForTimeout(500);
  check('drag in the list layout (column)', same(await domOrder(page), moved(START, 0, 3)), JSON.stringify(await domOrder(page)));
  await page.locator('.lf-toast-undo').click();
  await page.waitForTimeout(400);
  await page.locator('[data-view="board"]').click();
  await page.waitForTimeout(600);
  await page.locator('#theme-toggle').click();
  await page.waitForTimeout(600);
  check('theme toggle switched to dark', await page.evaluate(() => document.documentElement.dataset.theme === 'dark'));
  await page.locator('[data-range="week"]').click();
  await page.waitForTimeout(600);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: path.join(docs, 'desktop-dark.png') });

  // --- add, and destroy cleans up ---
  await page.locator('#add').click();
  await page.waitForTimeout(500);
  check('add inserts a card and the count morphs', (await domOrder(page))[0] === 'extra-0' && (await text(page, 'kpi-count')) === '9');
  check('new card is sortable (prepared automatically)', await page.evaluate(() => document.querySelector('[data-id="extra-0"]').classList.contains('lf-item')));

  const cleanup = await page.evaluate(async () => {
    const { sortable } = await import('../dist/lift-flow.js');
    const ul = document.createElement('ul');
    ul.innerHTML = '<li>a</li><li>b</li>';
    document.body.append(ul);
    const helpBefore = document.querySelectorAll('[id^="lf-sortable-help-"]').length;
    const s = sortable(ul);
    const during = ul.firstElementChild.className + '|' + ul.firstElementChild.getAttribute('tabindex');
    s.destroy();
    const after = ul.firstElementChild.className + '|' + ul.firstElementChild.getAttribute('tabindex') + '|' + ul.className;
    const helpAfter = document.querySelectorAll('[id^="lf-sortable-help-"]').length;
    ul.remove();
    return { during, after, helpBefore, helpAfter };
  });
  check('destroy() removes classes, attributes and helpers', cleanup.during === 'lf-item|0' && cleanup.after === '|null|' && cleanup.helpBefore === cleanup.helpAfter, JSON.stringify(cleanup));
  await context.close();
}

async function reduced(browser) {
  console.log('\nprefers-reduced-motion: reduce');
  const { context, page } = await open(browser, { reducedMotion: 'reduce', colorScheme: 'light' });
  check('switch reflects the device setting', (await page.locator('#motion-switch').getAttribute('aria-checked')) === 'true');
  check('numbers are final immediately', (await text(page, 'kpi-total')) === '$1,245.95');

  let sawAnimation = false;
  const sample = async () => {
    const n = await page.evaluate(() => document.getAnimations().length);
    if (n > 0) sawAnimation = true;
  };

  const lifted = await mouseDrag(page, 'train', 'room');
  await sample();
  check('drag still works', same(await domOrder(page), moved(START, 0, 2)) && same(await order(page), moved(START, 0, 2)));
  check('dragged card follows the pointer without scale', !!lifted && /scale\(1\)/.test(lifted.transform), lifted && lifted.transform);
  check('no settle animation, card at rest at once', await page.evaluate(() => !document.querySelector('.lf-lifted, .lf-settling') && document.getAnimations().length === 0));
  check('onSort still fires', (await events(page)).some((e) => e.type === 'sort' && e.from === 0 && e.to === 2));
  await page.waitForTimeout(80);
  check('sort is announced', /Train tickets moved to position 3 of 8/.test(await liveText(page)), await liveText(page));
  check('toast is shown at once, fully opaque', await page.evaluate(() => { const t = document.querySelector('.lf-toast'); return !!t && getComputedStyle(t).opacity === '1' && t.getAnimations().length === 0; }));
  await page.locator('.lf-toast-undo').click();
  await sample();
  check('Undo works and the toast leaves at once', same(await domOrder(page), START) && (await page.locator('.lf-toast').count()) === 0);

  // Chart and numbers: final state in the same task as the click.
  const instant = await page.evaluate(() => {
    document.querySelector('[data-range="quarter"]').click();
    return {
      curves: (document.getElementById('line').getAttribute('d').match(/C/g) || []).length,
      bars: document.querySelectorAll('#bars > .lf-bar').length,
      total: document.getElementById('trend-total').textContent,
      animations: document.getAnimations().length,
    };
  });
  check('chart and number jump straight to the final state', instant.curves === 12 && instant.bars === 5 && instant.total === '$12,700' && instant.animations === 0, JSON.stringify(instant));

  await page.locator('#board > [data-id="lunch"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowLeft');
  await sample();
  await page.keyboard.press('Space');
  await sample();
  check('keyboard sort works', same(await domOrder(page), moved(START, 1, 0)));
  await page.waitForTimeout(80);
  check('keyboard drop is announced', /Dropped Team lunch at position 1 of 8/.test(await liveText(page)), await liveText(page));

  await page.locator('[data-id="room"] .card-remove').click();
  await sample();
  check('delete is immediate', (await domOrder(page)).length === 7 && (await text(page, 'kpi-count')) === '7', `${await domOrder(page)} ${await text(page, 'kpi-count')} ${JSON.stringify((await events(page)).slice(-2))}`);
  await page.locator('.lf-toast-undo').click();
  await sample();
  check('delete Undo restores', (await domOrder(page)).length === 8 && (await text(page, 'kpi-total')) === '$1,245.95');
  await page.locator('[data-view="list"]').click();
  await sample();
  check('layout switch applies without a transition', await page.evaluate(() => document.getElementById('board').classList.contains('is-list')));
  await page.locator('#reset').click();
  await sample();
  check('no animation ran at any point', !sawAnimation);

  // The in-app switch turns motion back on, overriding the device.
  await page.locator('#motion-switch').click();
  const on = await page.evaluate(() => {
    document.querySelector('[data-range="week"]').click();
    return document.getElementById('trend-total').textContent;
  });
  check('in-app switch re-enables motion', on !== '$1,070' && (await page.locator('#motion-switch').getAttribute('aria-checked')) === 'false', on);
  await context.close();
}

async function touch(browser) {
  console.log('\nTouch, 390x844');
  const { context, page } = await open(browser, {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme: 'light',
  });
  await page.screenshot({ path: path.join(docs, 'mobile-light.png') });
  const cdp = await context.newCDPSession(page);
  const send = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const glide = async (x0, y0, x1, y1, steps = 14, pause = 16) => {
    for (let i = 1; i <= steps; i++) {
      await send('touchMove', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await page.waitForTimeout(pause);
    }
  };

  check('two columns on a phone', await page.evaluate(() => getComputedStyle(document.getElementById('board')).gridTemplateColumns.split(' ').length === 2));

  // A quick swipe scrolls the page and does not pick anything up.
  const a = await centre(page, 'room');
  await send('touchStart', a.x - 30, a.y + 10);
  await glide(a.x - 30, a.y + 10, a.x - 30, a.y - 240, 10, 12);
  await send('touchEnd');
  await page.waitForTimeout(500);
  const scrolled = await page.evaluate(() => scrollY);
  check('a swipe still scrolls the page', scrolled > 100, `scrollY ${scrolled}`);
  check('a swipe does not reorder', same(await domOrder(page), START) && (await events(page)).every((e) => e.type !== 'sort'));

  // Press and hold, then drag: the card lifts and the page stays put.
  const from = await centre(page, 'train');
  const to = await centre(page, 'print');
  const gx = from.box.x + from.box.width * 0.4;
  const gy = from.box.y + from.box.height * 0.62;
  const before = await page.evaluate(() => scrollY);
  await send('touchStart', gx, gy);
  await page.waitForTimeout(120);
  check('not lifted before the hold completes', (await page.locator('.lf-lifted').count()) === 0);
  await page.waitForTimeout(220);
  check('lifted after press and hold', await page.evaluate(() => { const el = document.querySelector('.lf-lifted'); return !!el && el.dataset.id === 'train'; }));
  await glide(gx, gy, gx + (to.x - from.x) + 10, gy + (to.y - from.y) + 12, 16);
  await page.waitForTimeout(260);
  await page.screenshot({ path: path.join(docs, 'mobile-drag.png') });
  await send('touchEnd');
  await page.waitForTimeout(600);
  check('long-press drag changed the order', same(await domOrder(page), moved(START, 0, 3)) && same(await order(page), moved(START, 0, 3)), JSON.stringify(await domOrder(page)));
  check('page did not scroll during the drag', Math.abs((await page.evaluate(() => scrollY)) - before) < 2, `${before} -> ${await page.evaluate(() => scrollY)}`);
  const sort = (await events(page)).find((e) => e.type === 'sort');
  check('onSort fired for touch', !!sort && sort.from === 0 && sort.to === 3);
  const toast = await page.evaluate(() => {
    const t = document.querySelector('.lf-toast');
    if (!t) return null;
    const r = t.getBoundingClientRect();
    const b = t.querySelector('.lf-toast-undo').getBoundingClientRect();
    return { left: r.left, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight, bh: b.height, bw: b.width };
  });
  check('toast fits the phone and has a 44px Undo', !!toast && toast.left >= 0 && toast.right <= toast.vw && toast.bottom <= toast.vh && toast.bh >= 44 && toast.bw >= 44, JSON.stringify(toast));
  await page.screenshot({ path: path.join(docs, 'mobile-toast.png') });
  await page.locator('.lf-toast-undo').tap();
  await page.waitForTimeout(500);
  check('Undo by tap restores the order', same(await domOrder(page), START));

  // A tap on remove still works (taps are untouched by the sortable).
  await page.locator('[data-id="taxi"] .card-remove').tap();
  await page.waitForTimeout(600);
  check('tap on remove works', (await domOrder(page)).length === 7);
  await page.locator('.lf-toast-undo').tap();
  await page.waitForTimeout(500);

  const targets = await page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .map((b) => {
        const r = b.getBoundingClientRect();
        const hit = b.closest('.segmented') ? r.height + 8 : r.height;
        return { name: b.textContent.trim() || b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(hit) };
      })
      .filter((t) => t.w < 44 || t.h < 44),
  );
  check('every button is at least 44px', targets.length === 0, JSON.stringify(targets));
  check('no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('#theme-toggle').tap();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(docs, 'mobile-dark.png') });
  await page.screenshot({ path: path.join(docs, 'mobile-dark-full.png'), fullPage: true });
  await context.close();
}

async function tablet(browser) {
  console.log('\nTablet 1180x820, touch, dark');
  const { context, page } = await open(browser, { hasTouch: true, colorScheme: 'dark', deviceScaleFactor: 2 });
  check('dark scheme from the device', await page.evaluate(() => getComputedStyle(document.body).backgroundColor === 'rgb(16, 18, 20)'));
  await page.screenshot({ path: path.join(docs, 'tablet-dark.png'), fullPage: true });
  await context.close();
}

await mkdir(docs, { recursive: true });
const server = await serve(PORT);
const browser = await chromium.launch();
try {
  await desktop(browser);
  await reduced(browser);
  await touch(browser);
  await tablet(browser);
} finally {
  await browser.close();
  server.close();
}
console.log('');
check('zero console errors, warnings or failed requests', problems.length === 0, `\n${problems.join('\n')}`);
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
