/** Side of the square viewBox the blob paths are drawn in. */
export const BLOB_VIEWBOX = 200;

/** mulberry32: tiny seeded PRNG, so a seed always draws the same blob. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Closed organic shape in a 200 × 200 viewBox: `points` radii around a circle, each moved
 * by up to `variance` (0..1) of the radius, joined by a Catmull-Rom spline turned into
 * cubic Béziers so the outline stays smooth.
 */
export function generateBlobPath(seed: number, points = 6, variance = 0.25): string {
  const random = seededRandom(seed);
  const center = BLOB_VIEWBOX / 2;
  const radius = center * 0.8;
  const count = Math.max(3, Math.round(points));
  const spread = Math.min(Math.max(variance, 0), 1);
  const vertices = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const r = radius * (1 - spread + random() * spread);
    return { x: center + Math.cos(angle) * r, y: center + Math.sin(angle) * r };
  });
  const at = (i: number) => vertices[(i + count) % count] ?? { x: center, y: center };
  const segments = vertices.map((p1, i) => {
    const p0 = at(i - 1);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    return `C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(p2.x)} ${round(p2.y)}`;
  });
  const start = at(0);
  return `M${round(start.x)} ${round(start.y)} ${segments.join(' ')} Z`;
}
