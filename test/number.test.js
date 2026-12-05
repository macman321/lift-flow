import test from 'node:test';
import assert from 'node:assert/strict';
import { createNumberFormatter, interpolateNumber, pickFormatOptions } from '../src/number.js';
import { easeInOutCubic, easeOutCubic } from '../src/timing.js';

test('interpolateNumber hits both ends exactly', () => {
  assert.equal(interpolateNumber(10, 20, 0), 10);
  assert.equal(interpolateNumber(10, 20, 1), 20);
  assert.equal(interpolateNumber(10, 20, 0.5), 15);
  assert.equal(interpolateNumber(0.1, 0.3, 1), 0.3);
  assert.equal(interpolateNumber(5, -5, 0.25), 2.5);
  assert.equal(interpolateNumber(1, 2, -3), 1);
  assert.equal(interpolateNumber(1, 2, 7), 2);
});

test('ease-out never overshoots, so money never shows more than the total', () => {
  let last = 0;
  for (let i = 0; i <= 100; i++) {
    const v = interpolateNumber(0, 1284.5, easeOutCubic(i / 100));
    assert.ok(v <= 1284.5 && v >= last);
    last = v;
  }
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeOutCubic(5), 1);
});

test('formats plain numbers with the locale', () => {
  assert.equal(createNumberFormatter({ locale: 'en-US' })(1234567.891), '1,234,567.891');
  assert.equal(createNumberFormatter({ locale: 'de-DE', maximumFractionDigits: 0 })(1234567.891), '1.234.568');
});

test('currency option implies currency style', () => {
  assert.equal(createNumberFormatter({ locale: 'en-US', currency: 'USD' })(1234.5), '$1,234.50');
  assert.equal(createNumberFormatter({ locale: 'en-GB', currency: 'GBP' })(0.5), '£0.50');
  const eur = createNumberFormatter({ locale: 'de-DE', currency: 'EUR' })(1234.5);
  assert.match(eur, /^1\.234,50\s€$/);
});

test('percent style', () => {
  assert.equal(createNumberFormatter({ locale: 'en-US', style: 'percent' })(0.42), '42%');
  assert.equal(
    createNumberFormatter({ locale: 'en-US', style: 'percent', maximumFractionDigits: 1 })(0.4256),
    '42.6%',
  );
});

test('compact notation and other Intl options pass through', () => {
  assert.equal(createNumberFormatter({ locale: 'en-US', notation: 'compact' })(15300), '15K');
});

test('custom format function wins', () => {
  const f = createNumberFormatter({ format: (n) => `${Math.round(n)} pts`, currency: 'USD' });
  assert.equal(f(41.7), '42 pts');
});

test('negative zero is shown as zero', () => {
  assert.equal(createNumberFormatter({ locale: 'en-US', maximumFractionDigits: 0 })(-0), '0');
});

test('pickFormatOptions drops animation options', () => {
  assert.deepEqual(
    pickFormatOptions({ duration: 300, from: 2, easing: () => 0, onUpdate() {}, currency: 'EUR', locale: 'fr-FR' }),
    { currency: 'EUR', locale: 'fr-FR' },
  );
});
