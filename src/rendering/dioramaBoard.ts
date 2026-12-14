import * as THREE from 'three';
import {
  DIORAMA_BUILDING_SPAN,
  DIORAMA_CELL_SIZE,
  DIORAMA_COLS,
  DIORAMA_ROWS,
  getAdjacentConnectionFlags,
  gridCellToWorld,
  validatePlacementCandidate,
  worldToGridCell
} from '../domain/dioramaTransactions.ts';
import type {
  BlueprintDef,
  ColorDef,
  DioramaPlacement,
  FinishedItem,
  MaterialDef,
  PlacementType,
  SaveState
} from '../domain/types.ts';
import type { MaterialFactory } from './materialFactory.ts';
import { ModelFactory } from './modelFactory.ts';
import { buildPropOrTerrainModel } from './propFactory.ts';

export interface DioramaSyncParams {
  saveState: SaveState;
  blueprintsById: Record<string, BlueprintDef>;
  materialsById: Record<string, MaterialDef>;
  colorsById: Record<string, ColorDef>;
  selectedPlacementId: string | null;
  showGrid: boolean;
  showRecommendedGuide: boolean;
}

/**
 * 디오라마 바닥판, 그리드, 추천 배치 가이드, 배치된 건물/소품/도로를 관리한다.
 */
export class DioramaBoard3D {
  readonly group = new THREE.Group();
  readonly boardSurfaceMesh: THREE.Mesh;

  private readonly placementsAnchor = new THREE.Group();
  private readonly guideAnchor = new THREE.Group();
  private readonly gridGroup = new THREE.Group();
  private readonly hoverPreviewGroup = new THREE.Group();

  private readonly staticGeometries: THREE.BufferGeometry[] = [];
  private readonly staticMaterials: THREE.Material[] = [];
  private readonly dynamicDisposables: Array<() => void> = [];

  private readonly hoverMatOk: THREE.MeshBasicMaterial;
  private readonly hoverMatBad: THREE.MeshBasicMaterial;
  private readonly selectionRingMat: THREE.MeshBasicMaterial;
  private readonly recGhostMat: THREE.MeshStandardMaterial;

  private readonly modelFactory: ModelFactory;
  private readonly materialFactory: MaterialFactory;

  constructor(modelFactory: ModelFactory, materialFactory: MaterialFactory) {
    this.modelFactory = modelFactory;
    this.materialFactory = materialFactory;

    const boardW = DIORAMA_COLS * DIORAMA_CELL_SIZE;
    const boardD = DIORAMA_ROWS * DIORAMA_CELL_SIZE;

    const frameGeo = new THREE.BoxGeometry(boardW + 0.36, 0.14, boardD + 0.36);
    const frameMat = materialFactory.getCraftMaterial('wood_balsa', '#9b7c5b');
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.set(0, -0.072, 0);
    frame.receiveShadow = true;
    frame.castShadow = true;
    this.group.add(frame);

    const topGeo = new THREE.BoxGeometry(boardW, 0.02, boardD);
    const topMat = materialFactory.getCraftMaterial('paper_card', '#cfd8be');
    this.boardSurfaceMesh = new THREE.Mesh(topGeo, topMat);
    this.boardSurfaceMesh.position.set(0, -0.005, 0);
    this.boardSurfaceMesh.receiveShadow = true;
    this.group.add(this.boardSurfaceMesh);

    this.staticGeometries.push(frameGeo, topGeo);

    // 8 x 6 그리드 라인
    const lineMat = new THREE.LineBasicMaterial({
      color: '#5c6b54',
      transparent: true,
      opacity: 0.45
    });
    this.staticMaterials.push(lineMat);

    const pts: THREE.Vector3[] = [];
    const halfW = boardW / 2;
    const halfD = boardD / 2;
    for (let c = 0; c <= DIORAMA_COLS; c += 1) {
      const x = -halfW + c * DIORAMA_CELL_SIZE;
      pts.push(new THREE.Vector3(x, 0.008, -halfD));
      pts.push(new THREE.Vector3(x, 0.008, halfD));
    }
    for (let r = 0; r <= DIORAMA_ROWS; r += 1) {
      const z = -halfD + r * DIORAMA_CELL_SIZE;
      pts.push(new THREE.Vector3(-halfW, 0.008, z));
      pts.push(new THREE.Vector3(halfW, 0.008, z));
    }
    const gridGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const gridLines = new THREE.LineSegments(gridGeo, lineMat);
    this.staticGeometries.push(gridGeo);
    this.gridGroup.add(gridLines);

    this.hoverMatOk = new THREE.MeshBasicMaterial({
      color: '#6b915f',
      transparent: true,
      opacity: 0.46
    });
    this.hoverMatBad = new THREE.MeshBasicMaterial({
      color: '#c45b4a',
      transparent: true,
      opacity: 0.48
    });
    this.selectionRingMat = new THREE.MeshBasicMaterial({
      color: '#d49d3a',
      transparent: true,
      opacity: 0.72
    });
    this.recGhostMat = new THREE.MeshStandardMaterial({
      color: '#7c9674',
      transparent: true,
      opacity: 0.28,
      roughness: 0.9,
      depthWrite: false
    });
    this.staticMaterials.push(
      this.hoverMatOk,
      this.hoverMatBad,
      this.selectionRingMat,
      this.recGhostMat
    );

    this.buildRecommendedGuides();

    this.group.add(
      this.gridGroup,
      this.guideAnchor,
      this.placementsAnchor,
      this.hoverPreviewGroup
    );
    this.group.visible = false;
  }

  private buildRecommendedGuides(): void {
    const spots: Array<{
      gx: number;
      gz: number;
      span: number;
      h: number;
    }> = [
      { gx: 0, gz: 1, span: 2, h: 0.65 },
      { gx: 3, gz: 0, span: 2, h: 0.75 },
      { gx: 5, gz: 2, span: 2, h: 0.72 },
      { gx: 2, gz: 3, span: 1, h: 0.05 },
      { gx: 3, gz: 3, span: 1, h: 0.05 },
      { gx: 4, gz: 3, span: 1, h: 0.05 }
    ];

    for (const s of spots) {
      const size = s.span * DIORAMA_CELL_SIZE - 0.08;
      const geo = new THREE.BoxGeometry(size, s.h, size);
      const mesh = new THREE.Mesh(geo, this.recGhostMat);
      const pos = gridCellToWorld(s.gx, s.gz, s.span);
      mesh.position.set(pos.wx, s.h / 2 + 0.01, pos.wz);
      this.staticGeometries.push(geo);
      this.guideAnchor.add(mesh);
    }
  }

  getPlacementWorldPosition(placement: DioramaPlacement): {
    wx: number;
    wz: number;
  } {
    if (placement.placementType === 'free') {
      return { wx: placement.x, wz: placement.z };
    }
    const span =
      placement.placementType === 'grid' &&
      placement.blueprintId !== 'fence_wood' &&
      placement.blueprintId !== 'road_stone'
        ? DIORAMA_BUILDING_SPAN
        : 1;
    return gridCellToWorld(placement.x, placement.z, span);
  }

  /**
   * 보드 위 월드 좌표를 배치 타입에 맞게 스냅/클램프하고 유효성을 판정한다.
   */
  evaluateBoardPoint(
    worldPoint: THREE.Vector3,
    state: SaveState,
    candidate: {
      placementId?: string;
      blueprintId: string;
      placementType: PlacementType;
      rotationDeg: number;
    }
  ): { x: number; z: number; wx: number; wz: number; ok: boolean } {
    if (candidate.placementType === 'free') {
      const maxX = (DIORAMA_COLS * DIORAMA_CELL_SIZE) / 2 - 0.25;
      const maxZ = (DIORAMA_ROWS * DIORAMA_CELL_SIZE) / 2 - 0.25;
      const x = THREE.MathUtils.clamp(worldPoint.x, -maxX, maxX);
      const z = THREE.MathUtils.clamp(worldPoint.z, -maxZ, maxZ);
      const check = validatePlacementCandidate(state, {
        ...candidate,
        x,
        z
      });
      return { x, z, wx: x, wz: z, ok: check.ok };
    }

    const span =
      candidate.placementType === 'grid' &&
      candidate.blueprintId !== 'fence_wood' &&
      candidate.blueprintId !== 'road_stone'
        ? DIORAMA_BUILDING_SPAN
        : 1;
    const snapped = worldToGridCell(worldPoint.x, worldPoint.z, span);
    const gx = Math.max(0, Math.min(DIORAMA_COLS - span, snapped.gx));
    const gz = Math.max(0, Math.min(DIORAMA_ROWS - span, snapped.gz));
    const world = gridCellToWorld(gx, gz, span);
    const check = validatePlacementCandidate(state, {
      ...candidate,
      x: gx,
      z: gz
    });
    return { x: gx, z: gz, wx: world.wx, wz: world.wz, ok: check.ok };
  }

  showPlacementFootprintPreview(
    wx: number,
    wz: number,
    placementType: PlacementType,
    blueprintId: string,
    ok: boolean
  ): void {
    this.clearHoverPreview();
    const span =
      placementType === 'grid' &&
      blueprintId !== 'fence_wood' &&
      blueprintId !== 'road_stone'
        ? DIORAMA_BUILDING_SPAN
        : 1;
    const size =
      placementType === 'free'
        ? 0.42
        : span * DIORAMA_CELL_SIZE - 0.06;
    const geo = new THREE.BoxGeometry(size, 0.04, size);
    const mesh = new THREE.Mesh(geo, ok ? this.hoverMatOk : this.hoverMatBad);
    mesh.position.set(wx, 0.025, wz);
    this.hoverPreviewGroup.add(mesh);
    mesh.userData['disposeGeo'] = geo;
  }

  clearHoverPreview(): void {
    while (this.hoverPreviewGroup.children.length > 0) {
      const child = this.hoverPreviewGroup.children[0]!;
      this.hoverPreviewGroup.remove(child);
      const geo = child.userData['disposeGeo'] as
        | THREE.BufferGeometry
        | undefined;
      geo?.dispose();
    }
  }

  sync(params: DioramaSyncParams): void {
    this.gridGroup.visible = params.showGrid;
    this.guideAnchor.visible = params.showGrid && params.showRecommendedGuide;

    while (this.placementsAnchor.children.length > 0) {
      this.placementsAnchor.remove(this.placementsAnchor.children[0]!);
    }
    for (const disposeFn of this.dynamicDisposables) {
      disposeFn();
    }
    this.dynamicDisposables.length = 0;

    for (const placement of Object.values(params.saveState.placements)) {
      const item: FinishedItem | undefined =
        params.saveState.items[placement.itemId];
      if (!item) continue;

      const wrapper = new THREE.Group();
      wrapper.userData['placementId'] = placement.id;
      const world = this.getPlacementWorldPosition(placement);
      wrapper.position.set(world.wx, 0.005, world.wz);
      wrapper.rotation.y = -THREE.MathUtils.degToRad(placement.rotationDeg);

      const bp = params.blueprintsById[item.blueprintId];
      if (bp) {
        const built = this.modelFactory.buildHouseModel({
          blueprint: bp,
          selections: item.selections,
          finishSelections: item.finishSelections,
          materialsById: params.materialsById,
          colorsById: params.colorsById
        });
        const buildingScale = 0.52;
        built.root.scale.setScalar(buildingScale);
        built.root.position.y = -built.minY * buildingScale;
        wrapper.add(built.root);
        this.dynamicDisposables.push(() => built.dispose());
      } else {
        const connections = getAdjacentConnectionFlags(
          params.saveState.placements,
          placement
        );
        const builtProp = buildPropOrTerrainModel(
          item.blueprintId,
          this.materialFactory,
          connections
        );
        wrapper.add(builtProp.root);
        this.dynamicDisposables.push(() => builtProp.dispose());
      }

      wrapper.traverse((obj) => {
        obj.userData['placementId'] = placement.id;
      });

      if (params.showGrid && placement.id === params.selectedPlacementId) {
        const span =
          placement.placementType === 'grid' &&
          placement.blueprintId !== 'fence_wood' &&
          placement.blueprintId !== 'road_stone'
            ? DIORAMA_BUILDING_SPAN
            : 1;
        const ringSize =
          placement.placementType === 'free'
            ? 0.46
            : span * DIORAMA_CELL_SIZE - 0.04;
        const ringGeo = new THREE.BoxGeometry(ringSize, 0.025, ringSize);
        const ring = new THREE.Mesh(ringGeo, this.selectionRingMat);
        ring.position.y = 0.015;
        wrapper.add(ring);
        this.dynamicDisposables.push(() => ringGeo.dispose());
      }

      this.placementsAnchor.add(wrapper);
    }
  }

  getPlacedObjects(): THREE.Object3D[] {
    return this.placementsAnchor.children;
  }

  dispose(): void {
    this.clearHoverPreview();
    for (const d of this.dynamicDisposables) d();
    this.dynamicDisposables.length = 0;
    for (const g of this.staticGeometries) g.dispose();
    for (const m of this.staticMaterials) m.dispose();
  }
}
