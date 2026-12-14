import { describe, expect, it } from 'vitest';
import {
  applyCutSegment,
  getCuttingTemplateVertices,
  sampleCuttingCheckpoints
} from '../domain/cuttingPath.ts';

describe('P0-04 cuttingPath', () => {
  it('completes cutting when tracing the full dashed outline even with fast drags (C05)', () => {
    const verts = getCuttingTemplateVertices('part_walls');
    const cps = sampleCuttingCheckpoints(verts, 48);
    let visited = cps.map(() => false);

    let prev = verts[0]!;
    for (let i = 1; i < verts.length; i += 1) {
      const next = verts[i]!;
      const res = applyCutSegment(prev, next, cps, visited);
      visited = res.visited;
      prev = next;
    }

    const finalRes = applyCutSegment(prev, prev, cps, visited);
    expect(finalRes.completed).toBe(true);
    expect(finalRes.ratio).toBeGreaterThanOrEqual(0.95);
  });

  it('does NOT complete prematurely when an entire edge is left uncut', () => {
    const verts = getCuttingTemplateVertices('part_base');
    const cps = sampleCuttingCheckpoints(verts, 48);
    let visited = cps.map(() => false);

    // Trace only 3 of the 4 edges (skipping the final edge back to verts[0])
    let prev = verts[0]!;
    for (let i = 1; i < verts.length - 1; i += 1) {
      const next = verts[i]!;
      const res = applyCutSegment(prev, next, cps, visited);
      visited = res.visited;
      prev = next;
    }

    const partialRes = applyCutSegment(prev, prev, cps, visited);
    expect(partialRes.completed).toBe(false);
    expect(partialRes.ratio).toBeLessThan(0.95);
  });

  it('does not lose cutting progress or fail when dragging off-path (C06)', () => {
    const verts = getCuttingTemplateVertices('part_base');
    const cps = sampleCuttingCheckpoints(verts, 48);
    let visited = cps.map(() => false);

    const onPath = applyCutSegment(verts[0]!, verts[1]!, cps, visited);
    visited = onPath.visited;
    const countAfterPath = onPath.visitedCount;
    expect(countAfterPath).toBeGreaterThan(0);

    const offPath = applyCutSegment(
      { x: 0.02, y: 0.02 },
      { x: 0.98, y: 0.04 },
      cps,
      visited
    );
    expect(offPath.visitedCount).toBe(countAfterPath);
  });
});
