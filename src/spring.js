/**
 * spring(): a damped spring solved analytically. Pure maths, no DOM, no timers.
 *
 * The spring travels from `from` to `to`. Ask it where it is at any time with
 * `value(ms)`, how long it takes to come to rest with `duration`, or turn it
 * into a CSS `linear()` easing string with `easing()`.
 */

const DEFAULTS = {
  stiffness: 600,
  damping: 34,
  mass: 1,
  velocity: 0,
  from: 0,
  to: 1,
  restDelta: 0.005,
};

/** Ready-made feels. All settle in roughly 200 to 400 ms. */
export const SPRING_PRESETS = {
  /** A firm settle with a small, friendly overshoot. Good for a dropped card. */
  settle: { stiffness: 600, damping: 34, mass: 1 },
  /** A quick pop for the lift when something is picked up. */
  lift: { stiffness: 700, damping: 30, mass: 1 },
  /** No overshoot at all (critically damped). Good for values such as money. */
  calm: { stiffness: 625, damping: 50, mass: 1 },
};

/**
 * Normalised progress (0 at rest start, 1 at target) at time t seconds.
 * `v0` is the starting velocity in progress units per second.
 */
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

/**
 * @param {object} [options]
 * @param {number} [options.stiffness=600] Spring constant. Higher is faster.
 * @param {number} [options.damping=34]    Friction. Higher means less bounce.
 * @param {number} [options.mass=1]        Weight. Higher is slower and heavier.
 * @param {number} [options.velocity=0]    Starting speed, in value units per second.
 * @param {number} [options.from=0]
 * @param {number} [options.to=1]
 * @param {number} [options.restDelta=0.005] How close to the target (as a share of the distance) counts as "at rest".
 * @returns {{ value(ms:number):number, progress(ms:number):number, duration:number, samples(count?:number):number[], easing(count?:number):string, config:object }}
 */
export function spring(options = {}) {
  const config = { ...DEFAULTS, ...options };
  const { stiffness, damping, mass, from, to, restDelta } = config;
  if (!(stiffness > 0) || !(mass > 0) || !(damping >= 0)) {
    throw new RangeError('spring(): stiffness and mass must be > 0 and damping must be >= 0');
  }
  const distance = to - from;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  // Velocity is given in value units; the solver works on normalised progress.
  const v0 = distance === 0 ? 0 : config.velocity / distance;

  const progress = (ms) => progressAt(ms / 1000, w0, zeta, v0);

  // Rest time: the last moment the spring is further than restDelta from the
  // target. Undamped springs never rest, so the search is capped.
  const MAX_MS = 3000;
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
    for (let i = 0; i < n; i++) out[i] = progress((duration * i) / (n - 1));
    out[0] = 0;
    out[n - 1] = 1;
    return out;
  };

  return {
    config,
    duration,
    progress,
    value: (ms) => (ms >= duration ? to : from + distance * progress(ms)),
    samples,
    /** A CSS `linear()` easing that replays this spring over `duration` ms. */
    easing: (count = 24) =>
      `linear(${samples(count)
        .map((v) => +v.toFixed(4))
        .join(', ')})`,
  };
}
