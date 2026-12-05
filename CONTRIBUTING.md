# Contributing

Thanks for wanting to help. lift-flow is small on purpose, so the bar for new features is "does this make
lift, flow or hand off better?".

## Getting set up

```sh
git clone https://github.com/macman321/lift-flow.git
cd lift-flow
npm install
npm run dev        # builds, watches src/, serves http://localhost:5173/demo/
```

## Before you open a pull request

```sh
npm run build      # refreshes dist/ (commit the result)
npm test           # unit tests, no browser needed
npx playwright install chromium   # once
npm run verify     # drives the demo in headless Chromium, rewrites docs/*.png
```

## House rules

- No runtime dependencies. `esbuild` builds the bundle; `playwright` is only used by `npm run verify` and
  `npm run record`.
- Animate `transform` and `opacity` only. The one exception is the `d` attribute of a morphing SVG path.
- Keep motion short (about 150 to 400 ms) and never make people wait for it.
- Everything must work with `prefers-reduced-motion: reduce`: no movement, same result, still announced.
- Keyboard and screen-reader behaviour is part of the feature, not an extra.
- Maths and logic that need no DOM live in pure modules (`spring.js`, `reorder.js`, `paths.js`, `number.js`,
  `timing.js`) and get a unit test.
- Demo data stays obviously fictional.

## Reporting bugs

Please include the browser and device, whether reduced motion is on, and the smallest page that shows the
problem.
