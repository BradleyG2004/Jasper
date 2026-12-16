import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BLOB_VIEWBOX, generateBlobPath } from './blobPath.ts';

const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

void describe('generateBlobPath', () => {
  void it('draws the same blob for the same seed', () => {
    assert.equal(generateBlobPath(7), generateBlobPath(7));
  });

  void it('draws different blobs for different seeds', () => {
    assert.notEqual(generateBlobPath(1), generateBlobPath(2));
  });

  void it('is a closed path with one cubic segment per point', () => {
    const path = generateBlobPath(3, 8);
    assert.match(path, /^M[\d.]+ [\d.]+ .* Z$/);
    assert.equal(path.match(/C/g)?.length, 8);
  });

  void it('keeps at least 3 points', () => {
    assert.equal(generateBlobPath(3, 1).match(/C/g)?.length, 3);
  });

  void it('stays inside the viewBox', () => {
    for (const seed of [1, 42, 999]) {
      for (const n of numbers(generateBlobPath(seed, 7, 1))) {
        assert.ok(n >= 0 && n <= BLOB_VIEWBOX, `${n} out of the viewBox`);
      }
    }
  });

  void it('draws a circle-like shape without variance', () => {
    const [x, y] = numbers(generateBlobPath(5, 4, 0));
    assert.deepEqual([x, y], [180, 100]);
  });
});
