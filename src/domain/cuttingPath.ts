export interface Point2D {
  x: number;
  y: number;
}

export interface CuttingTemplate {
  partId: string;
  vertices: Point2D[];
  innerGuides?: Array<[Point2D, Point2D]>;
}

const TEMPLATES_BY_PART: Record<string, CuttingTemplate> = {
  part_base: {
    partId: 'part_base',
    vertices: [
      { x: 0.14, y: 0.2 },
      { x: 0.86, y: 0.2 },
      { x: 0.86, y: 0.8 },
      { x: 0.14, y: 0.8 },
      { x: 0.14, y: 0.2 }
    ],
    innerGuides: [
      [{ x: 0.24, y: 0.3 }, { x: 0.76, y: 0.3 }],
      [{ x: 0.24, y: 0.7 }, { x: 0.76, y: 0.7 }]
    ]
  },
  part_walls: {
    partId: 'part_walls',
    vertices: [
      { x: 0.5, y: 0.12 },
      { x: 0.82, y: 0.42 },
      { x: 0.82, y: 0.86 },
      { x: 0.18, y: 0.86 },
      { x: 0.18, y: 0.42 },
      { x: 0.5, y: 0.12 }
    ],
    innerGuides: [
      [{ x: 0.18, y: 0.42 }, { x: 0.82, y: 0.42 }]
    ]
  },
  part_roof: {
    partId: 'part_roof',
    vertices: [
      { x: 0.15, y: 0.18 },
      { x: 0.85, y: 0.18 },
      { x: 0.85, y: 0.82 },
      { x: 0.15, y: 0.82 },
      { x: 0.15, y: 0.18 }
    ],
    innerGuides: [
      [{ x: 0.15, y: 0.5 }, { x: 0.85, y: 0.5 }]
    ]
  },
  part_trim: {
    partId: 'part_trim',
    vertices: [
      { x: 0.2, y: 0.18 },
      { x: 0.8, y: 0.18 },
      { x: 0.8, y: 0.82 },
      { x: 0.2, y: 0.82 },
      { x: 0.2, y: 0.18 }
    ],
    innerGuides: [
      [{ x: 0.5, y: 0.18 }, { x: 0.5, y: 0.82 }],
      [{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }]
    ]
  },
  part_chimney: {
    partId: 'part_chimney',
    vertices: [
      { x: 0.32, y: 0.14 },
      { x: 0.68, y: 0.14 },
      { x: 0.68, y: 0.86 },
      { x: 0.32, y: 0.86 },
      { x: 0.32, y: 0.14 }
    ],
    innerGuides: [
      [{ x: 0.32, y: 0.34 }, { x: 0.68, y: 0.34 }]
    ]
  },
  part_shopfront: {
    partId: 'part_shopfront',
    vertices: [
      { x: 0.14, y: 0.24 },
      { x: 0.86, y: 0.24 },
      { x: 0.86, y: 0.76 },
      { x: 0.14, y: 0.76 },
      { x: 0.14, y: 0.24 }
    ],
    innerGuides: [
      [{ x: 0.14, y: 0.44 }, { x: 0.86, y: 0.44 }],
      [{ x: 0.14, y: 0.62 }, { x: 0.86, y: 0.62 }]
    ]
  }
};

export function getCuttingTemplate(partId: string): CuttingTemplate {
  return TEMPLATES_BY_PART[partId] ?? TEMPLATES_BY_PART['part_base']!;
}

export function getCuttingTemplateVertices(partId: string): Point2D[] {
  return getCuttingTemplate(partId).vertices;
}

/**
 * 경로를 일정 간격의 체크포인트로 샘플링한다.
 */
export function sampleCuttingCheckpoints(
  vertices: readonly Point2D[],
  sampleCount = 48
): Point2D[] {
  if (vertices.length < 2) return [];

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < vertices.length - 1; i += 1) {
    const a = vertices[i]!;
    const b = vertices[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen <= 0) return [];

  const points: Point2D[] = [];
  for (let s = 0; s < sampleCount; s += 1) {
    const targetDist = (s / sampleCount) * totalLen;
    let acc = 0;
    for (let i = 0; i < segLengths.length; i += 1) {
      const segLen = segLengths[i]!;
      if (acc + segLen >= targetDist || i === segLengths.length - 1) {
        const t = segLen > 0 ? (targetDist - acc) / segLen : 0;
        const a = vertices[i]!;
        const b = vertices[i + 1]!;
        points.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t
        });
        break;
      }
      acc += segLen;
    }
  }
  return points;
}

export interface CutProgressResult {
  visited: boolean[];
  visitedCount: number;
  totalCount: number;
  ratio: number;
  completed: boolean;
}

/**
 * 이전 포인터 위치와 현재 포인터 위치 사이를 보간해 경로 체크포인트를 누적한다.
 * 한 변을 통째로 건너뛰지 않도록 95% 이상(예: 48개 중 46개) 따라와야 완료되며,
 * 경로 밖 이탈 입력은 기존 완료 상태를 감소시키지 않는다.
 */
export function applyCutSegment(
  prevPoint: Point2D | null,
  nextPoint: Point2D,
  checkpoints: readonly Point2D[],
  visited: readonly boolean[],
  tolerance = 0.068,
  completionThreshold = 0.95
): CutProgressResult {
  const nextVisited = [...visited];
  const start = prevPoint ?? nextPoint;
  const dist = Math.hypot(nextPoint.x - start.x, nextPoint.y - start.y);
  const steps = Math.max(1, Math.min(28, Math.ceil(dist / 0.015)));

  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const px = start.x + (nextPoint.x - start.x) * t;
    const py = start.y + (nextPoint.y - start.y) * t;

    for (let i = 0; i < checkpoints.length; i += 1) {
      if (nextVisited[i]) continue;
      const cp = checkpoints[i]!;
      if (Math.hypot(px - cp.x, py - cp.y) <= tolerance) {
        nextVisited[i] = true;
      }
    }
  }

  const visitedCount = nextVisited.filter(Boolean).length;
  const totalCount = checkpoints.length;
  const ratio = totalCount > 0 ? visitedCount / totalCount : 0;

  return {
    visited: nextVisited,
    visitedCount,
    totalCount,
    ratio,
    completed: ratio >= completionThreshold
  };
}
