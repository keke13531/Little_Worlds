import * as THREE from 'three';
import {
  applyCutSegment,
  getCuttingTemplate,
  type Point2D,
  sampleCuttingCheckpoints
} from '../domain/cuttingPath.ts';
import type { MaterialPresetId } from '../domain/types.ts';

export interface CuttingBoardSnapshot {
  partId: string;
  partName: string;
  presetId: MaterialPresetId;
  swatchHex: string;
  alreadyDone: boolean;
}

/**
 * 재단 단계(P0-04)에서 작업대 매트 위에 놓이는 평면 판재와 점선 가이드를 렌더링한다.
 */
export class CuttingBoard3D {
  readonly group = new THREE.Group();
  readonly sheetMesh: THREE.Mesh;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly sheetGeo: THREE.BoxGeometry;
  private readonly faceMat: THREE.MeshStandardMaterial;
  private readonly edgeMat: THREE.MeshStandardMaterial;

  private currentPreset: MaterialPresetId = 'paper_card';
  private currentSwatch = '#F2EBDD';
  private vertices: Point2D[] = [];
  private innerGuides: Array<[Point2D, Point2D]> = [];
  private checkpoints: Point2D[] = [];
  private visited: boolean[] = [];
  private prevPoint: Point2D | null = null;
  private cursorPoint: Point2D | null = null;
  private completed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 368;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable for cutting board.');
    }
    this.ctx = ctx;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.faceMat = new THREE.MeshStandardMaterial({
      map: this.texture,
      roughness: 0.88,
      metalness: 0
    });
    this.edgeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8b08e'),
      roughness: 0.9,
      metalness: 0
    });

    this.sheetGeo = new THREE.BoxGeometry(2.35, 0.032, 1.68);
    this.sheetMesh = new THREE.Mesh(this.sheetGeo, [
      this.edgeMat,
      this.edgeMat,
      this.faceMat,
      this.edgeMat,
      this.edgeMat,
      this.edgeMat
    ]);
    this.sheetMesh.position.set(0, 0.018, 0);
    this.sheetMesh.receiveShadow = true;
    this.sheetMesh.castShadow = true;

    this.group.add(this.sheetMesh);
    this.group.visible = false;
  }

  loadPart(snapshot: CuttingBoardSnapshot): void {
    const template = getCuttingTemplate(snapshot.partId);
    this.currentPreset = snapshot.presetId;
    this.currentSwatch = snapshot.swatchHex;
    this.vertices = template.vertices;
    this.innerGuides = template.innerGuides ?? [];
    this.checkpoints = sampleCuttingCheckpoints(this.vertices, 48);
    this.visited = this.checkpoints.map(() => snapshot.alreadyDone);
    this.prevPoint = null;
    this.cursorPoint = null;
    this.completed = snapshot.alreadyDone;

    this.edgeMat.color.set(snapshot.swatchHex).multiplyScalar(0.84);
    this.redraw();
  }

  beginStroke(uv: THREE.Vector2): { ratio: number; completed: boolean } {
    const pt = { x: uv.x, y: 1 - uv.y };
    this.prevPoint = pt;
    this.cursorPoint = pt;
    return this.advanceToPoint(pt);
  }

  moveStroke(uv: THREE.Vector2): { ratio: number; completed: boolean } {
    const pt = { x: uv.x, y: 1 - uv.y };
    this.cursorPoint = pt;
    return this.advanceToPoint(pt);
  }

  endStroke(): void {
    this.prevPoint = null;
    this.cursorPoint = null;
    this.redraw();
  }

  private advanceToPoint(pt: Point2D): { ratio: number; completed: boolean } {
    if (this.completed) {
      this.redraw();
      return { ratio: 1, completed: true };
    }
    const res = applyCutSegment(
      this.prevPoint,
      pt,
      this.checkpoints,
      this.visited
    );
    this.prevPoint = pt;
    this.visited = res.visited;
    this.completed = res.completed;
    this.redraw();
    return { ratio: res.ratio, completed: res.completed };
  }

  private redraw(): void {
    const { width: w, height: h } = this.canvas;
    const ctx = this.ctx;

    ctx.fillStyle = this.currentSwatch;
    ctx.fillRect(0, 0, w, h);

    if (this.currentPreset === 'paper_corrugated') {
      ctx.strokeStyle = 'rgba(104, 78, 52, 0.14)';
      ctx.lineWidth = 4;
      for (let y = 6; y < h; y += 14) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (this.currentPreset === 'wood_balsa') {
      ctx.strokeStyle = 'rgba(110, 82, 52, 0.15)';
      ctx.lineWidth = 2;
      for (let y = 10; y < h; y += 18) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.35, y + 4, w * 0.7, y - 4, w, y);
        ctx.stroke();
      }
    } else if (this.currentPreset === 'foliage_sponge') {
      ctx.fillStyle = 'rgba(72, 102, 58, 0.18)';
      for (let x = 10; x < w; x += 20) {
        for (let y = 10; y < h; y += 20) {
          ctx.beginPath();
          ctx.arc(x + ((y % 40) * 0.25), y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (this.currentPreset === 'paper_embossed') {
      ctx.strokeStyle = 'rgba(130, 114, 94, 0.16)';
      ctx.lineWidth = 1.5;
      for (let x = 14; x < w; x += 22) {
        for (let y = 14; y < h; y += 22) {
          ctx.beginPath();
          ctx.arc(x + ((y / 22) % 2) * 11, y, 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (this.currentPreset === 'fabric_linen') {
      ctx.strokeStyle = 'rgba(116, 102, 88, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 8; x < w; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 8; y < h; y += 10) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (this.currentPreset === 'paper_kraft' || this.currentPreset === 'clay_matte') {
      ctx.fillStyle = 'rgba(108, 82, 58, 0.14)';
      for (let x = 12; x < w; x += 22) {
        for (let y = 12; y < h; y += 22) {
          ctx.fillRect(x, y, 3, 2);
        }
      }
    } else {
      ctx.fillStyle = 'rgba(140, 120, 95, 0.08)';
      for (let x = 14; x < w; x += 28) {
        for (let y = 14; y < h; y += 28) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }

    ctx.strokeStyle = 'rgba(72, 68, 62, 0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // 내부 접힘/참고선
    if (this.innerGuides.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(120, 96, 75, 0.38)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      for (const [a, b] of this.innerGuides) {
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 점선 재단 가이드
    if (this.vertices.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#5a4e42';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 9]);
      ctx.beginPath();
      const v0 = this.vertices[0]!;
      ctx.moveTo(v0.x * w, v0.y * h);
      for (let i = 1; i < this.vertices.length; i += 1) {
        const v = this.vertices[i]!;
        ctx.lineTo(v.x * w, v.y * h);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 연속 절단선 궤적 (연결된 선분으로 칼집 표현)
    ctx.save();
    ctx.strokeStyle = this.completed ? '#5c7053' : '#b87d32';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.checkpoints.length; i += 1) {
      const nextIdx = (i + 1) % this.checkpoints.length;
      if (this.visited[i] && this.visited[nextIdx]) {
        const a = this.checkpoints[i]!;
        const b = this.checkpoints[nextIdx]!;
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      } else if (this.visited[i]) {
        const a = this.checkpoints[i]!;
        ctx.fillStyle = this.completed ? '#5c7053' : '#b87d32';
        ctx.beginPath();
        ctx.arc(a.x * w, a.y * h, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 아직 안 자른 시작점/남은 구간 힌트 점 표시
    if (!this.completed) {
      const firstUnvisited = this.visited.findIndex((v) => !v);
      if (firstUnvisited >= 0) {
        const pt = this.checkpoints[firstUnvisited]!;
        ctx.fillStyle = '#5c7053';
        ctx.beginPath();
        ctx.arc(pt.x * w, pt.y * h, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#faf6ec';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    // 현재 커터 위치 표시
    if (this.cursorPoint) {
      ctx.fillStyle = '#48443e';
      ctx.beginPath();
      ctx.arc(
        this.cursorPoint.x * w,
        this.cursorPoint.y * h,
        7,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.faceMat.dispose();
    this.edgeMat.dispose();
    this.sheetGeo.dispose();
  }
}
