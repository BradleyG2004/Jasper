import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeLayers, toDayNumber, type LayerInput } from './weeks.ts';

const WINDOW = { start: toDayNumber('2026-12-07'), days: 12 * 7 };

/** Item `name` covering [first, last] days of December 2026 (inclusive). */
function item(name: string, first: number, last: number): LayerInput<string> {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    item: name,
    span: {
      start: toDayNumber(`2026-12-${pad(first)}`),
      end: toDayNumber(`2026-12-${pad(last)}`) + 1,
    },
  };
}

function layerOf(result: ReturnType<typeof computeLayers<string>>): Record<string, number> {
  return Object.fromEntries(result.layers.map(({ item: name, layer }) => [name, layer]));
}

void describe('computeLayers', () => {
  void it('0 occupation: nothing placed, empty row', () => {
    assert.deepEqual(computeLayers([], WINDOW), { layers: [], overflow: [], maxBand: -1 });
  });

  void it('1 occupation: layer 0', () => {
    const result = computeLayers([item('a', 8, 10)], WINDOW);
    assert.deepEqual(layerOf(result), { a: 0 });
    assert.equal(result.maxBand, 0);
  });

  void it('2 overlapping: layers 0 and 1', () => {
    const result = computeLayers([item('a', 8, 10), item('b', 9, 12)], WINDOW);
    assert.deepEqual(layerOf(result), { a: 0, b: 1 });
    assert.equal(result.maxBand, 1);
  });

  void it('2 side by side: both on layer 0 (day precision)', () => {
    const result = computeLayers([item('a', 7, 9), item('b', 10, 10)], WINDOW);
    assert.deepEqual(layerOf(result), { a: 0, b: 0 });
    assert.equal(result.maxBand, 0);
  });

  void it('3 overlapping: layers 0, 1, 2, no overflow', () => {
    const result = computeLayers([item('a', 8, 12), item('b', 9, 11), item('c', 10, 10)], WINDOW);
    assert.deepEqual(layerOf(result), { a: 0, b: 1, c: 2 });
    assert.deepEqual(result.overflow, []);
    assert.equal(result.maxBand, 2);
  });

  void it('4+ overlapping: 3 layers by start date, the rest in one "+N" group', () => {
    const result = computeLayers(
      [
        item('late', 10, 10),
        item('a', 7, 9),
        item('b', 8, 10),
        item('c', 8, 11),
        item('d', 9, 9),
        item('e', 9, 10),
      ],
      WINDOW,
    );
    // a frees layer 0 after the 9th, so "late" (10th) takes it back.
    assert.deepEqual(layerOf(result), { a: 0, c: 1, b: 2, late: 0 });
    const [group, ...others] = result.overflow;
    assert.ok(group);
    assert.equal(others.length, 0);
    assert.deepEqual(group.items, ['e', 'd']);
    assert.deepEqual(group.span, item('', 9, 10).span);
    assert.equal(result.maxBand, 3);
  });

  void it('separate overlap zones give separate "+N" groups', () => {
    const result = computeLayers(
      [
        ...['a', 'b', 'c', 'd'].map((name) => item(name, 7, 8)),
        ...['e', 'f', 'g', 'h'].map((name) => item(name, 20, 21)),
      ],
      WINDOW,
    );
    assert.deepEqual(
      result.overflow.map((group) => group.items),
      [['d'], ['h']],
    );
  });

  void it('reuses a layer once it is free again', () => {
    const result = computeLayers([item('a', 7, 8), item('b', 8, 9), item('c', 9, 10)], WINDOW);
    assert.deepEqual(layerOf(result), { a: 0, b: 1, c: 0 });
  });

  void it('puts the longest first on equal starts', () => {
    const result = computeLayers([item('short', 8, 8), item('long', 8, 20)], WINDOW);
    assert.deepEqual(layerOf(result), { long: 0, short: 1 });
  });

  void it('ignores occupations outside the window and clips the others', () => {
    const before = { item: 'before', span: { start: WINDOW.start - 10, end: WINDOW.start } };
    const across = { item: 'across', span: { start: WINDOW.start - 3, end: WINDOW.start + 2 } };
    const result = computeLayers([before, across], WINDOW);
    assert.deepEqual(layerOf(result), { across: 0 });
    assert.deepEqual(result.layers[0]?.span, { start: WINDOW.start, end: WINDOW.start + 2 });
  });
});
