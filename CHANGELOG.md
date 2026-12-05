# Changelog

All notable changes to this project are written down here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.1.0

First release.

### Added

- `sortable()`: drag-to-sort with mouse, touch (press and hold) and pen; lift, FLIP neighbours, spring settle;
  full keyboard support with screen-reader announcements; `onSort({ from, to, item })`.
- `undoToast()`: an accessible Undo toast with a 44px target, safe-area support, auto-dismiss that pauses on
  hover and focus, and Ctrl/Cmd+Z.
- `morphNumber()`: numbers count to their new value with `Intl.NumberFormat` formatting.
- `morphPath()` and `morphBars()`: charts morph between datasets of different lengths.
- `stagger()`: staggered entry with a capped total time.
- `flow()`: View Transitions wrapper with a plain fallback.
- `flip()`: the FLIP helper used by `sortable()`, for your own layout changes.
- `spring()`: an analytic damped spring, with CSS `linear()` easing output.
- `announce()`, `prefersReducedMotion()`, `setReducedMotion()` and pure helpers (`moveItem`, `linePath`, ...).
- `lift-flow.css` with `--lf-*` custom properties.
- Demo page, unit tests and a headless browser check of the demo.
