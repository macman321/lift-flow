# lift-flow

**Lift.** Things you grab lift up.
**Flow.** Things that change flow to their new state instead of jumping.
**Hand off.** A finished action hands off with an Undo.

A tiny, dependency-free motion kit for web interfaces. Plain ES modules that work in a bare HTML page and
sit happily next to React, Vue or Svelte. About 14 kB gzipped as shipped (less after your bundler minifies
it), and you can import only the parts you use.

![The demo: a card is dragged, the chart morphs, an Undo toast appears](docs/demo.gif)

[Live demo](https://macman321.github.io/lift-flow/) · [Changelog](CHANGELOG.md) · [MIT licence](LICENSE)

| | |
| --- | --- |
| ![A lifted card mid-drag](docs/desktop-drag.png) | ![The Undo toast after a drop](docs/desktop-toast.png) |

## Quick start (one minute)

Copy `dist/lift-flow.js` and `dist/lift-flow.css` into your project (or install from GitHub:
`npm install github:macman321/lift-flow`), then:

```html
<link rel="stylesheet" href="./lift-flow.css" />

<ul id="tasks">
  <li>Write the brief</li>
  <li>Book the room</li>
  <li>Send the invites</li>
</ul>

<script type="module">
  import { sortable, undoToast } from './lift-flow.js';

  const list = document.getElementById('tasks');
  const sorter = sortable(list, {
    onSort({ from, to, item }) {
      undoToast(`Moved "${item.textContent}"`, {
        onUndo: () => sorter.move(to, from),
      });
    },
  });
</script>
```

That is a list you can reorder with a mouse, a finger, a pen or the keyboard, with an Undo after every
move. With a bundler: `import { sortable } from 'lift-flow'` and `import 'lift-flow/css'`.

## API

Every function is a named export of `lift-flow`.

### `sortable(listEl, options)` — lift

Drag-to-sort for the children of `listEl`. The grabbed item lifts (scale and shadow), its neighbours flow
out of the way, and the drop settles with a spring. Works for columns, rows and wrapping grids, with items
of different sizes.

```js
import { sortable, moveItem } from 'lift-flow';

let tasks = ['Brief', 'Room', 'Invites'];

const sorter = sortable(document.querySelector('#tasks'), {
  onSort({ from, to, item }) {
    tasks = moveItem(tasks, from, to); // keep your own data in step
  },
});

// later
sorter.destroy();
```

- **Mouse:** drag. A plain click still clicks.
- **Touch and pen:** press and hold (220 ms), then drag. A quick swipe still scrolls the page.
- **Keyboard:** focus an item, `Space` to pick up, arrow keys to move (`Home`/`End` jump to the ends),
  `Space` or `Enter` to drop, `Escape` to cancel. Every step is announced to screen readers.

| Option | Default | What it does |
| --- | --- | --- |
| `onSort({ from, to, item, items })` | | Called once after a drop that changed the order. |
| `onStart({ index, item })`, `onCancel({ index, item })` | | Pick-up and cancel hooks. |
| `items` | every child | Selector for the sortable children. |
| `handle` | whole item | Selector for a drag handle inside each item. |
| `ignore` | links, buttons, fields, `[data-lf-no-drag]` | Parts of an item that never start a drag. |
| `longPress` | `220` | Hold time in ms before a touch or pen drag starts. |
| `liftScale` | `1.03` | How much the grabbed item grows. |
| `tilt` | `0` | Degrees the grabbed item tilts. |
| `axis` | `'auto'` | `'x'`, `'y'`, `'grid'`, or work it out from the layout. |
| `keyboard` | `true` | Keyboard sorting and announcements. |
| `autoScroll` | `true` | Scroll when dragging near an edge. |
| `label(item)` | `aria-label` or text | Name used in announcements. |
| `messages` | English | Override announcement texts: `instructions`, `pickedUp`, `moved`, `dropped`, `cancelled`, `sorted`. |

Returns `{ destroy(), move(from, to), refresh(), items() }`. `move()` reorders with the same flowing motion
and does not call `onSort`, which makes it the natural Undo. A `lf:sort` event with the same detail also
bubbles from the list. Children marked `data-lf-static` are left alone.

The list is reordered in the DOM for you. With a framework, update your state in `onSort` so the next
render agrees with what is on screen.

### `undoToast(message, { onUndo, duration })` — hand off

A small toast that says what happened and offers Undo. It never blocks the page.

```js
import { undoToast } from 'lift-flow';

row.remove();
undoToast('Invoice removed', {
  onUndo: () => list.append(row),
  duration: 6000,
});
```

- Styled by `lift-flow.css`, never a browser dialog. The Undo button is a 44 px touch target.
- Sits above the home indicator (`env(safe-area-inset-bottom)`); lift it over a tab bar with
  `--lf-toast-offset`.
- Leaves by itself after `duration` ms (default 6000). The timer pauses while the pointer is over it or
  focus is inside it, and while the tab is hidden.
- Lives in a `role="status"` live region, so it is read out without stealing focus.
- `Ctrl`/`Cmd`+`Z` triggers Undo while it is visible (`shortcut: false` to turn off). `Escape` dismisses
  it when it has focus.
- One toast at a time: a new one replaces the old.

Other options: `undoLabel`, `onDismiss(reason)` with reason `'timeout' | 'undo' | 'replaced' | 'dismiss'`,
`container`, `returnFocus`. Returns `{ el, dismiss(), undo() }`.

### `morphNumber(el, to, options)` — flow

A number counts to its new value. Digits are tabular so the text does not wobble, and the default easing
never overshoots (money should not flash past its total).

```js
import { morphNumber } from 'lift-flow';

morphNumber(totalEl, 1284.5, { currency: 'EUR' });            // €1,284.50
morphNumber(shareEl, 0.42, { style: 'percent' });             // 42%
morphNumber(countEl, 128, { from: 0, duration: 300 });        // count up from zero
morphNumber(scoreEl, 87, { format: (n) => `${Math.round(n)} pts` });
```

Formatting uses `Intl.NumberFormat`: pass `locale`, `currency`, `style`, `maximumFractionDigits`,
`notation` and friends, or your own `format` function. It starts from the value it last showed (or
`data-lf-value`, or `from`); the first time, with none of those, it simply sets the number. Returns
`{ finished, cancel() }`.

### `morphPath(svgPathEl, toPoints, options)` and `morphBars(el, values, options)` — flow

A chart line morphs to a new dataset, even when the number of points changes. Both lines are resampled
at one shared set of positions so every point has a partner; with straight segments the first and last
frames match the real lines exactly.

```js
import { morphPath, morphBars } from 'lift-flow';

const path = document.querySelector('#trend path');
morphPath(path, [[0, 80], [100, 40], [200, 65], [300, 20]]);            // 4 points
morphPath(path, week.map((v, i) => [i * 50, 100 - v]), { curve: 'smooth' }); // now 7 points

morphBars(document.querySelector('#bars'), [12, 30, 18]);
morphBars(document.querySelector('#bars'), [8, 22, 31, 14, 9], { label: 'Orders per day' });
```

`morphPath` options: `duration` (360), `curve` (`'linear'` or `'smooth'`, a curve that never overshoots the
data), `baseline` (close the shape down to that y for an area fill), `from`, `easing`. Points are `[x, y]`
pairs or `{ x, y }` objects in SVG units. Use `linePath(points, options)` to draw the first frame yourself.

`morphBars` fills a sized element (say `height: 120px`) with one child per bar and moves them with
transforms only, so bars can be added and removed freely. Options: `max`, `gap` (0.3), `duration`, `label`.
Colour with `--lf-bar-color`.

### `stagger(elements, options)` — flow

A list or view arrives one piece after another: a short fade and a small rise.

```js
import { stagger } from 'lift-flow';

stagger(document.querySelectorAll('.card'));
stagger(listEl, { each: 30 });   // an element means "its children"
```

Options: `each` (45 ms between items), `duration` (320), `distance` (12 px), `maxTotal` (700): long lists
get tighter gaps so the whole entry never takes longer than that. Returns `{ finished, cancel() }`.
Nothing is left on the elements afterwards.

### `flow(updateFn)` — flow

Wraps a DOM update in the View Transitions API where the browser has it, and just runs the update where it
does not.

```js
import { flow } from 'lift-flow';

await flow(() => {
  panel.classList.toggle('is-list');
});
```

Give elements a `view-transition-name` and they travel to their new place; everything else cross-fades.
Transitions started by `flow()` last `--lf-flow-duration` (240 ms). Resolves to `true` if a transition
ran, `false` if the update was applied directly.

### `flip(elements, mutate, options)` — flow

The FLIP helper behind `sortable()`, for your own layout changes: removing a row, inserting one, filtering.

```js
import { flip } from 'lift-flow';

flip(listEl, () => row.remove());   // the rest close the gap instead of jumping
```

### `spring(options)`

A damped spring solved analytically. A pure function: no DOM, no timers.

```js
import { spring } from 'lift-flow';

const s = spring({ stiffness: 600, damping: 34, mass: 1, from: 0, to: 1 });
s.value(120);   // position after 120 ms
s.duration;     // ms until it is at rest
s.easing();     // "linear(0, 0.07, ...)" for CSS or the Web Animations API
```

`SPRING_PRESETS` has `settle`, `lift` and `calm` (no overshoot).

### Helpers

- `announce(message, { assertive })`: tell screen-reader users what happened.
- `prefersReducedMotion()` and `setReducedMotion(true | false | null)`: read, or override for an in-app
  "Reduce motion" switch.
- Pure helpers: `moveItem`, `clampIndex`, `targetIndex`, `detectAxis`, `linePath`, `alignLines`,
  `mixPoints`, `resample`, `barLayout`, `createNumberFormatter`, `interpolateNumber`, `staggerDelays`.

## Styling

`lift-flow.css` holds the few styles the kit needs. Restyle with custom properties:

```css
:root {
  --lf-lift-shadow: 0 16px 36px rgb(0 0 0 / 0.2);
  --lf-toast-bg: #1c1f26;
  --lf-toast-fg: #f5f6f8;
  --lf-toast-accent: #9ec1ff;
  --lf-toast-radius: 12px;
  --lf-toast-offset: 16px;      /* raise above a tab bar */
  --lf-flow-duration: 240ms;
  --lf-bar-color: currentColor;
}
```

Others: `--lf-lift-z`, `--lf-shadow-duration`, `--lf-toast-border`, `--lf-toast-shadow`,
`--lf-toast-max-width`, `--lf-toast-z`, `--lf-toast-font`, `--lf-bar-radius`. The defaults follow
`prefers-color-scheme`. Sortable items get the class `lf-item` (plus `lf-lifted` while held), are given
`position: relative`, and use their `::after` for the lift shadow.

## Principles

1. **Motion explains, it does not decorate.** Lift shows what you hold, flow shows what changed, the toast
   shows what you can take back.
2. **Short.** About 150 to 400 ms. The more often people see it, the shorter it should be.
3. **Never in the way.** Nothing waits for an animation. You can grab, click or type mid-flight, and a new
   change takes over from wherever the last one got to.
4. **Cheap to draw.** Only `transform` and `opacity` are animated. (The one exception: a morphing chart
   line rewrites the path's `d` attribute, which repaints but does not touch layout.)
5. **Respect "reduce motion".** No movement, same result.
6. **Touch first.** 44 px targets, safe areas, press-and-hold so scrolling still works.
7. **Undo beats "Are you sure?".** Let the action happen, then offer a way back.
8. **Clean up.** `destroy()` removes every listener, class and attribute it added.

## Accessibility and reduced motion

- `sortable()` is fully usable from the keyboard, and announces pick-up, each move, drop and cancel
  through a polite live region. Items get `tabindex="0"`, `aria-roledescription` and an
  `aria-describedby` with instructions (only where you have not set these yourself). Translate the texts
  with `messages`.
- `undoToast()` is a `role="status"` region: it is read out, never takes focus, and pauses on hover and
  focus so there is time to reach it.
- `morphNumber()` writes in-between values as text. Keep the element out of live regions, and use
  `announce()` for the final value if it matters.
- With `prefers-reduced-motion: reduce` (or `setReducedMotion(true)`): numbers and charts are set at once,
  lists reorder at once, `stagger()` does nothing, `flow()` applies the update directly, and the toast
  appears and leaves without animation. Order changes, `onSort`, Undo and announcements all still happen.
  The one thing that still moves is a card you are dragging, because it is following your finger; it does
  not scale, and it lands without a spring.

## Browser support

Current Chrome, Edge, Firefox and Safari (desktop and mobile). It uses Pointer Events, the Web Animations
API and `Intl.NumberFormat`. Two things are progressive:

- The drop spring uses CSS `linear()` easing (Chrome 113, Firefox 112, Safari 17.2); older browsers get a
  cubic-bezier with a similar overshoot.
- `flow()` uses same-document View Transitions (Chrome 111, Safari 18, Firefox 144); elsewhere the update
  is applied without a transition.

Automated checks run in headless Chromium. Please open an issue if something misbehaves on your device.

## Running the demo and tests

```sh
npm install
npm run build      # src/ -> dist/lift-flow.js + dist/lift-flow.css
npm test           # unit tests for the pure parts (node --test)
npm run dev        # rebuild on change and serve http://localhost:5173/demo/
npm run serve      # just serve http://localhost:5173/demo/

npx playwright install chromium   # once
npm run verify     # drive the demo in headless Chromium: drag, keyboard, touch, Undo, reduced motion
npm run record     # optional: docs/demo.mp4 and docs/demo.gif (needs ffmpeg)
```

The demo's data is invented.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE) © lift-flow contributors
