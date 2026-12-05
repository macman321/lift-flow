/** Number tweening and formatting. Pure: no DOM. */

import { lerp } from './timing.js';

/** The value part-way between `from` and `to`. t = 0 gives from, t = 1 gives to. */
export function interpolateNumber(from, to, t) {
  if (t <= 0) return from;
  if (t >= 1) return to;
  return lerp(from, to, t);
}

/**
 * Build a number formatter from friendly options.
 *
 *   createNumberFormatter({ currency: 'EUR' })            -> "€1,234.50"
 *   createNumberFormatter({ style: 'percent' })           -> "42%"   (pass 0.42)
 *   createNumberFormatter({ maximumFractionDigits: 0 })   -> "1,235"
 *   createNumberFormatter({ format: (n) => `${n} pts` })  -> your own function
 *
 * @param {object} [options]
 * @param {string|string[]} [options.locale] BCP 47 tag(s); the runtime default when omitted.
 * @param {'decimal'|'currency'|'percent'|'unit'} [options.style]
 * @param {string} [options.currency] ISO 4217 code. Implies style: 'currency'.
 * @param {(value:number)=>string} [options.format] Custom formatter; overrides everything else.
 * Any other Intl.NumberFormat option (notation, unit, minimumFractionDigits, ...) is passed through.
 * @returns {(value:number)=>string}
 */
export function createNumberFormatter(options = {}) {
  const { locale, format, ...intl } = options;
  if (typeof format === 'function') return (value) => String(format(value));
  if (intl.currency && !intl.style) intl.style = 'currency';
  const formatter = new Intl.NumberFormat(locale, intl);
  // Avoid "-0" flashing past while a value counts through zero.
  return (value) => formatter.format(Object.is(value, -0) ? 0 : value);
}

/** Options that belong to the formatter rather than the animation. */
export function pickFormatOptions(options = {}) {
  const { duration, from, easing, onUpdate, reducedMotion, ...rest } = options;
  return rest;
}
