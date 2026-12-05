import test from 'node:test';
import assert from 'node:assert/strict';

test('every module imports without a DOM', async () => {
  assert.equal(typeof globalThis.document, 'undefined');
  const lib = await import('../src/index.js');
  for (const name of [
    'sortable',
    'undoToast',
    'morphNumber',
    'morphPath',
    'morphBars',
    'stagger',
    'flow',
    'flip',
    'spring',
    'announce',
    'prefersReducedMotion',
    'setReducedMotion',
    'moveItem',
  ]) {
    assert.equal(typeof lib[name], 'function', name);
  }
});

test('environment helpers are safe without a DOM', async () => {
  const { prefersReducedMotion, setReducedMotion, announce, supportsViewTransitions, stagger } = await import(
    '../src/index.js'
  );
  assert.equal(prefersReducedMotion(), false);
  setReducedMotion(true);
  assert.equal(prefersReducedMotion(), true);
  setReducedMotion(null);
  assert.equal(prefersReducedMotion(), false);
  assert.doesNotThrow(() => announce('hello'));
  assert.equal(supportsViewTransitions(), false);
  await stagger([]).finished;
});

test('the built bundle exports the same API as the source', async () => {
  const src = await import('../src/index.js');
  const dist = await import('../dist/lift-flow.js');
  assert.deepEqual(Object.keys(dist).sort(), Object.keys(src).sort());
});
