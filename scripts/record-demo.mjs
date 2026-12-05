// Optional: record a short clip of the demo into docs/demo.mp4 and docs/demo.gif.
//   npm run build && npm run record
// Needs Playwright's Chromium (npx playwright install chromium) and ffmpeg on the PATH
// (or set FFMPEG=/path/to/ffmpeg). Without ffmpeg the raw .webm is kept instead.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const videoDir = path.join(docs, '.video');
const PORT = Number(process.env.PORT || 5181);
const SIZE = { width: 1180, height: 820 };
const GIF_LIMIT = 5 * 1024 * 1024;

function findFfmpeg() {
  const candidates = [process.env.FFMPEG, 'ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
  for (const bin of candidates.filter(Boolean)) {
    if (spawnSync(bin, ['-version'], { stdio: 'ignore' }).status === 0) return bin;
  }
  return null;
}

// A dot that follows the pointer so the clip shows what is being pressed.
function showPointer() {
  const dot = document.createElement('div');
  Object.assign(dot.style, {
    position: 'fixed',
    left: '-50px',
    top: '-50px',
    width: '26px',
    height: '26px',
    margin: '-13px 0 0 -13px',
    borderRadius: '50%',
    background: 'rgba(120,120,120,.28)',
    border: '2px solid rgba(120,120,120,.8)',
    zIndex: 100000,
    pointerEvents: 'none',
    transition: 'transform .12s',
  });
  document.body.append(dot);
  addEventListener('pointermove', (e) => {
    dot.style.left = `${e.clientX}px`;
    dot.style.top = `${e.clientY}px`;
  }, true);
  addEventListener('pointerdown', () => (dot.style.transform = 'scale(.75)'), true);
  addEventListener('pointerup', () => (dot.style.transform = ''), true);
}

await rm(videoDir, { recursive: true, force: true });
await mkdir(videoDir, { recursive: true });
const server = await serve(PORT);
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: SIZE,
  colorScheme: 'light',
  recordVideo: { dir: videoDir, size: SIZE },
});
const page = await context.newPage();
const { mouse } = page;
const pause = (ms) => page.waitForTimeout(ms);
const middle = async (selector, fx = 0.5, fy = 0.5) => {
  const box = await page.locator(selector).boundingBox();
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
};
const click = async (selector) => {
  const p = await middle(selector);
  await mouse.move(p.x, p.y, { steps: 14 });
  await pause(150);
  await mouse.down();
  await mouse.up();
};
const drag = async (fromId, toId) => {
  const a = await middle(`[data-id="${fromId}"]`, 0.4, 0.62);
  const b = await middle(`[data-id="${toId}"]`, 0.45, 0.66);
  await mouse.move(a.x, a.y, { steps: 14 });
  await pause(200);
  await mouse.down();
  await mouse.move(a.x + 8, a.y + 4, { steps: 3 });
  await pause(250);
  await mouse.move(b.x, b.y, { steps: 34 });
  await pause(350);
  await mouse.up();
};

await page.goto(`http://127.0.0.1:${PORT}/demo/`);
await page.waitForSelector('html[data-ready="true"]');
await page.evaluate(showPointer);
await pause(1100);

await drag('train', 'room'); // lift, flow
await pause(900);
await click('.lf-toast-undo'); // hand off
await pause(800);
await drag('taxi', 'lunch');
await pause(900);
await click('[data-id="room"] .card-remove'); // delete, total counts down
await pause(1000);
await click('.lf-toast-undo');
await pause(900);
await click('[data-view="list"]'); // flow()
await pause(900);
await click('[data-view="board"]');
await pause(800);
await page.evaluate(() => document.getElementById('trend-title').scrollIntoView({ behavior: 'smooth', block: 'start' }));
await pause(900);
await click('[data-range="month"]'); // chart morph 7 -> 4 points
await pause(1000);
await click('[data-range="quarter"]'); // 4 -> 13 points
await pause(1000);
await click('[data-range="week"]');
await pause(1100);

const video = page.video();
await context.close();
await browser.close();
server.close();

const webm = await video.path();
const ffmpeg = findFfmpeg();
if (!ffmpeg) {
  await rename(webm, path.join(docs, 'demo.webm'));
  await rm(videoDir, { recursive: true, force: true });
  console.log('ffmpeg not found: kept docs/demo.webm (no mp4 or gif made).');
  process.exit(0);
}

const run = (args) => {
  const result = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${args.join(' ')}`);
};
const mp4 = path.join(docs, 'demo.mp4');
const gif = path.join(docs, 'demo.gif');
run(['-i', webm, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', mp4]);

// Shrink the GIF step by step until it is under the limit.
const attempts = [
  { width: 720, fps: 15, colors: 96 },
  { width: 640, fps: 12, colors: 64 },
  { width: 560, fps: 10, colors: 48 },
  { width: 480, fps: 8, colors: 32 },
];
let made = null;
for (const a of attempts) {
  const filter = `fps=${a.fps},scale=${a.width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${a.colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=none:diff_mode=rectangle`;
  run(['-i', webm, '-filter_complex', filter, gif]);
  const { size } = await stat(gif);
  made = { ...a, size };
  if (size <= GIF_LIMIT) break;
}
await rm(videoDir, { recursive: true, force: true });
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
console.log(`docs/demo.mp4  ${mb((await stat(mp4)).size)}`);
console.log(`docs/demo.gif  ${mb(made.size)}  (${made.width}px, ${made.fps} fps)`);
if (made.size > GIF_LIMIT) {
  console.error('GIF is still over 5 MB; shorten the clip.');
  process.exit(1);
}
if (existsSync(videoDir) && (await readdir(videoDir)).length === 0) await rm(videoDir, { recursive: true, force: true });
