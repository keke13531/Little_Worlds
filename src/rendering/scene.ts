import * as THREE from 'three';
import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import type {
  BlueprintDef,
  DioramaCameraState,
  GraphicsQuality,
  PlacementType,
  SaveState
} from '../domain/types.ts';
import { CuttingBoard3D, type CuttingBoardSnapshot } from './cuttingBoard.ts';
import { DioramaBoard3D, type DioramaSyncParams } from './dioramaBoard.ts';
import { MaterialFactory } from './materialFactory.ts';
import {
  type BuiltHouseModel,
  type HouseBuildInput,
  ModelFactory
} from './modelFactory.ts';
import {
  type CameraViewPreset,
  OrbitPreviewController
} from './orbitPreview.ts';
import {
  createProceduralTextureSet,
  type ProceduralTextureSet
} from './proceduralTextures.ts';
import { buildPropOrTerrainModel } from './propFactory.ts';

export interface SceneMetrics {
  triangleCount: number;
  drawCalls: number;
}

export type SceneInteractionMode =
  | 'preview'
  | 'cut'
  | 'assemble'
  | 'paint'
  | 'diorama'
  | 'dioramaView';

export interface AssemblyStageConfig {
  blueprint: BlueprintDef;
  assembledIds: readonly string[];
  selectedPartId: string | null;
}

export interface PaintStageConfig {
  selectedPartId: string | null;
  targetHex: string;
}

export interface PendingDioramaPlacement {
  itemId: string;
  blueprintId: string;
  placementType: PlacementType;
  rotationDeg: number;
}

export interface WorkshopSceneOptions {
  container: HTMLElement;
  onContextLost: () => void;
  onContextRestored: () => void;
  onCutProgress?: (partId: string, ratio: number, completed: boolean) => void;
  onPartAssembled?: (partId: string) => void;
  onAssemblyRejected?: (message: string) => void;
  onPaintStroke?: (
    partId: string,
    deltaProgress: number,
    isStrokeStart: boolean
  ) => void;
  onPaintStrokeEnd?: () => void;
  onDioramaPlaceAt?: (x: number, z: number) => void;
  onDioramaSelectPlacement?: (placementId: string | null) => void;
  onDioramaMovePlacement?: (placementId: string, x: number, z: number) => void;
}

const ASSEMBLY_TRAY_SLOTS: Record<string, THREE.Vector3> = {
  part_base: new THREE.Vector3(-1.32, 0.02, 0.92),
  part_walls: new THREE.Vector3(-0.48, 0.02, 1.32),
  part_roof: new THREE.Vector3(1.3, 0.02, 0.88),
  part_trim: new THREE.Vector3(1.42, 0.02, -0.1),
  part_chimney: new THREE.Vector3(-1.38, 0.02, 0.04),
  part_shopfront: new THREE.Vector3(0.56, 0.02, 1.32)
};

const SNAP_DISTANCE_THRESHOLD = 0.68;

/**
 * 공방 작업대, 제작 단계(재단·조립·채색), 성장 외관(Lv.2), 작은 디오라마 씬을 통합 관리한다.
 */
export class WorkshopScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly textures: ProceduralTextureSet;
  private readonly materialFactory: MaterialFactory;
  private readonly modelFactory: ModelFactory;
  private readonly orbit: OrbitPreviewController;
  private readonly cuttingBoard: CuttingBoard3D;
  private readonly dioramaBoard: DioramaBoard3D;
  private readonly brushMarker: THREE.Mesh;
  private readonly modelAnchor = new THREE.Group();
  private readonly ghostAnchor = new THREE.Group();
  private readonly deskSurfaceGroup = new THREE.Group();
  private readonly workshopLv2Group = new THREE.Group();
  private readonly workshopLv3Group = new THREE.Group();
  private readonly deskGeometries: THREE.BufferGeometry[] = [];
  private readonly deskMaterials: THREE.Material[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
  private readonly dioramaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly dragIntersect = new THREE.Vector3();

  private currentModel: BuiltHouseModel | null = null;
  private currentPropModel: { root: THREE.Group; dispose: () => void } | null =
    null;
  private ghostMaterial: THREE.MeshStandardMaterial;
  private rafId: number | null = null;
  private disposed = false;
  private quality: GraphicsQuality = 'high';
  private workshopLevel = 1;
  private resizeObserver: ResizeObserver | null = null;

  private interactionMode: SceneInteractionMode = 'preview';
  private cuttingPartId = 'part_base';
  private assemblyConfig: AssemblyStageConfig | null = null;
  private paintConfig: PaintStageConfig = {
    selectedPartId: null,
    targetHex: '#e8dcc5'
  };
  private pendingPlacement: PendingDioramaPlacement | null = null;
  private dioramaSaveState: SaveState | null = null;
  private draggingPlacementId: string | null = null;
  private lastDioramaDragTarget: { x: number; z: number } | null = null;

  private activeStagePointerId: number | null = null;
  private draggingPartId: string | null = null;
  private paintStrokeStarted = false;
  private lastPaintScreenPos: { x: number; y: number } | null = null;
  private readonly trayRestTransforms = new Map<
    string,
    { pos: THREE.Vector3; scale: number }
  >();

  private readonly callbacks: WorkshopSceneOptions;

  constructor(options: WorkshopSceneOptions) {
    this.callbacks = options;
    this.container = options.container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'workshop-canvas';
    this.renderer.domElement.setAttribute(
      'aria-label',
      '3D 미니어처 작업대 영역'
    );
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eadcc7');
    this.scene.fog = new THREE.Fog('#eadcc7', 11, 22);

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 45);

    const hemi = new THREE.HemisphereLight('#fff7eb', '#bda88e', 1.15);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#fff0d8', 1.65);
    this.keyLight.position.set(3.8, 6.0, 3.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 18;
    const d = 3.4;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0008;
    this.scene.add(this.keyLight);

    const fillLight = new THREE.DirectionalLight('#f2f5f9', 0.45);
    fillLight.position.set(-3.6, 2.5, -2.8);
    this.scene.add(fillLight);

    this.textures = createProceduralTextureSet();
    this.materialFactory = new MaterialFactory(this.textures);
    this.modelFactory = new ModelFactory(this.materialFactory);
    this.cuttingBoard = new CuttingBoard3D();
    this.dioramaBoard = new DioramaBoard3D(
      this.modelFactory,
      this.materialFactory
    );

    this.ghostMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#879a7d'),
      transparent: true,
      opacity: 0.36,
      roughness: 0.9,
      metalness: 0,
      depthWrite: false
    });

    const markerGeo = new THREE.SphereGeometry(0.05, 12, 12);
    const markerMat = new THREE.MeshBasicMaterial({ color: '#e8dcc5' });
    this.brushMarker = new THREE.Mesh(markerGeo, markerMat);
    this.brushMarker.visible = false;
    this.deskGeometries.push(markerGeo);
    this.deskMaterials.push(markerMat);

    this.buildWorkbenchSurface();
    this.buildWorkshopLv2Props();
    this.buildWorkshopLv3Props();
    this.scene.add(this.deskSurfaceGroup);
    this.scene.add(this.workshopLv2Group);
    this.scene.add(this.workshopLv3Group);
    this.scene.add(this.cuttingBoard.group);
    this.scene.add(this.dioramaBoard.group);
    this.scene.add(this.modelAnchor);
    this.scene.add(this.ghostAnchor);
    this.scene.add(this.brushMarker);

    this.orbit = new OrbitPreviewController(
      this.renderer.domElement,
      this.camera,
      {
        minDistance: P0_TEST_CONFIG.camera.minDistance,
        maxDistance: P0_TEST_CONFIG.camera.maxDistance,
        defaultDistance: P0_TEST_CONFIG.camera.defaultDistance,
        defaultPolar: P0_TEST_CONFIG.camera.defaultPolar,
        defaultAzimuth: P0_TEST_CONFIG.camera.defaultAzimuth,
        target: new THREE.Vector3(0, 0.72, 0)
      }
    );

    this.bindStagePointerEvents();
    this.bindLifecycleEvents(options);
    this.resize();
    this.startLoop();
  }

  private buildWorkbenchSurface(): void {
    const deskGeo = new THREE.BoxGeometry(11.5, 0.3, 8.2);
    const deskMat = new THREE.MeshStandardMaterial({
      map: this.textures.workbenchWood,
      roughness: 0.86,
      metalness: 0
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.position.set(0, -0.22, 0);
    desk.receiveShadow = true;
    this.scene.add(desk);

    const matGeo = new THREE.BoxGeometry(4.0, 0.025, 3.2);
    const matMat = new THREE.MeshStandardMaterial({
      map: this.textures.cuttingMat,
      roughness: 0.85,
      metalness: 0
    });
    const cuttingMat = new THREE.Mesh(matGeo, matMat);
    cuttingMat.position.set(0, -0.012, 0);
    cuttingMat.receiveShadow = true;
    this.deskSurfaceGroup.add(cuttingMat);

    this.deskGeometries.push(deskGeo, matGeo);
    this.deskMaterials.push(deskMat, matMat);
  }

  /**
   * 공방 Lv.2 성장 시 작업대 뒤쪽에 기능적 수납 선반·물감 트레이·스탠드 조명이 자동 추가된다.
   */
  private buildWorkshopLv2Props(): void {
    const shelfMat = this.materialFactory.getCraftMaterial(
      'wood_balsa',
      '#8d6f52'
    );
    const rack = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.38, 0.36),
      shelfMat
    );
    rack.position.set(0, 0.14, -2.05);
    rack.castShadow = true;
    rack.receiveShadow = true;
    this.workshopLv2Group.add(rack);
    this.deskGeometries.push(rack.geometry);

    const jarColors = ['#e8dcc5', '#c48d79', '#91a18a', '#8cabb5'];
    jarColors.forEach((hex, idx) => {
      const jarGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.22, 10);
      const jar = new THREE.Mesh(
        jarGeo,
        this.materialFactory.getCraftMaterial('clay_matte', hex)
      );
      jar.position.set(-0.85 + idx * 0.24, 0.44, -2.02);
      jar.castShadow = true;
      this.workshopLv2Group.add(jar);
      this.deskGeometries.push(jarGeo);
    });

    // 황동 공방 스탠드 조명
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#b7985b',
      roughness: 0.38,
      metalness: 0.55
    });
    const shadeMat = this.materialFactory.getCraftMaterial(
      'paper_card',
      '#698064'
    );
    const baseGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.06, 12);
    const armGeo = new THREE.BoxGeometry(0.05, 0.95, 0.05);
    const shadeGeo = new THREE.ConeGeometry(0.22, 0.22, 12);

    const lampBase = new THREE.Mesh(baseGeo, brassMat);
    lampBase.position.set(-1.95, 0.01, -1.35);
    const lampArm = new THREE.Mesh(armGeo, brassMat);
    lampArm.position.set(-1.95, 0.5, -1.35);
    const lampShade = new THREE.Mesh(shadeGeo, shadeMat);
    lampShade.position.set(-1.78, 0.92, -1.25);
    lampShade.rotation.z = -0.55;

    this.workshopLv2Group.add(lampBase, lampArm, lampShade);
    this.deskGeometries.push(baseGeo, armGeo, shadeGeo);
    this.deskMaterials.push(brassMat);
    this.workshopLv2Group.visible = false;
  }

  /**
   * 공방 Lv.3 전문 공방 승격 시 우측 작업대 코너에 조색 팔레트·안료 병·엠보싱 프레스가 추가된다.
   */
  private buildWorkshopLv3Props(): void {
    const trayMat = this.materialFactory.getCraftMaterial(
      'wood_balsa',
      '#7f6349'
    );
    const pressMat = this.materialFactory.getCraftMaterial(
      'clay_matte',
      '#6b645c'
    );
    const paletteMat = this.materialFactory.getCraftMaterial(
      'paper_card',
      '#f2eadb'
    );

    const pressBaseGeo = new THREE.BoxGeometry(0.46, 0.14, 0.36);
    const pressArmGeo = new THREE.BoxGeometry(0.1, 0.28, 0.12);
    const pressLeverGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8);
    const paletteGeo = new THREE.BoxGeometry(0.56, 0.04, 0.34);

    const pressBase = new THREE.Mesh(pressBaseGeo, pressMat);
    pressBase.position.set(1.96, 0.07, -1.62);
    pressBase.castShadow = true;

    const pressArm = new THREE.Mesh(pressArmGeo, pressMat);
    pressArm.position.set(2.12, 0.24, -1.62);
    pressArm.castShadow = true;

    const pressLever = new THREE.Mesh(pressLeverGeo, trayMat);
    pressLever.position.set(1.98, 0.38, -1.62);
    pressLever.rotation.z = 0.55;
    pressLever.castShadow = true;

    const palette = new THREE.Mesh(paletteGeo, paletteMat);
    palette.position.set(1.42, 0.02, -1.55);
    palette.receiveShadow = true;

    this.workshopLv3Group.add(pressBase, pressArm, pressLever, palette);
    this.deskGeometries.push(pressBaseGeo, pressArmGeo, pressLeverGeo, paletteGeo);

    const pigmentSwatches = ['#c67d69', '#8a9e82', '#d7b774', '#86a2af'];
    pigmentSwatches.forEach((hex, idx) => {
      const wellGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.03, 10);
      const well = new THREE.Mesh(
        wellGeo,
        this.materialFactory.getCraftMaterial('clay_matte', hex)
      );
      well.position.set(1.24 + idx * 0.12, 0.05, -1.55);
      this.workshopLv3Group.add(well);
      this.deskGeometries.push(wellGeo);
    });

    this.workshopLv3Group.visible = false;
  }

  private updateNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
  }

  private bindStagePointerEvents(): void {
    const canvas = this.renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (
        this.interactionMode === 'preview' ||
        this.interactionMode === 'dioramaView'
      ) {
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.activeStagePointerId !== null) {
        this.cancelActiveStageInteraction();
        return;
      }

      this.updateNdc(e.clientX, e.clientY);

      if (this.interactionMode === 'diorama' && this.dioramaSaveState) {
        if (this.pendingPlacement) {
          const hits = this.raycaster.intersectObject(
            this.dioramaBoard.boardSurfaceMesh,
            false
          );
          const hit = hits[0];
          if (!hit) return;
          const ev = this.dioramaBoard.evaluateBoardPoint(
            hit.point,
            this.dioramaSaveState,
            this.pendingPlacement
          );
          this.dioramaBoard.showPlacementFootprintPreview(
            ev.wx,
            ev.wz,
            this.pendingPlacement.placementType,
            this.pendingPlacement.blueprintId,
            ev.ok
          );
          this.callbacks.onDioramaPlaceAt?.(ev.x, ev.z);
          return;
        }

        const placedHits = this.raycaster.intersectObjects(
          this.dioramaBoard.getPlacedObjects(),
          true
        );
        const placedHit = placedHits[0];
        if (placedHit) {
          const pId = placedHit.object.userData['placementId'] as
            | string
            | undefined;
          if (pId) {
            this.callbacks.onDioramaSelectPlacement?.(pId);
            this.activeStagePointerId = e.pointerId;
            this.draggingPlacementId = pId;
            this.lastDioramaDragTarget = null;
            this.orbit.setDragLocked(true);
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
          }
        } else {
          const boardHits = this.raycaster.intersectObject(
            this.dioramaBoard.boardSurfaceMesh,
            false
          );
          if (boardHits.length > 0) {
            this.callbacks.onDioramaSelectPlacement?.(null);
          }
        }
        return;
      }

      if (this.interactionMode === 'cut') {
        const hits = this.raycaster.intersectObject(
          this.cuttingBoard.sheetMesh,
          false
        );
        const hit = hits[0];
        if (!hit?.uv) return;

        this.activeStagePointerId = e.pointerId;
        this.orbit.setDragLocked(true);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        const res = this.cuttingBoard.beginStroke(hit.uv);
        this.callbacks.onCutProgress?.(
          this.cuttingPartId,
          res.ratio,
          res.completed
        );
        return;
      }

      if (
        this.interactionMode === 'assemble' &&
        this.currentModel &&
        this.assemblyConfig
      ) {
        const unAssembledGroups = this.assemblyConfig.blueprint.parts
          .filter((p) => !this.assemblyConfig!.assembledIds.includes(p.id))
          .map((p) => this.currentModel!.partGroups[p.id])
          .filter((g): g is THREE.Group => Boolean(g));

        const hits = this.raycaster.intersectObjects(unAssembledGroups, true);
        const hit = hits[0];
        if (!hit) return;

        const partId = hit.object.userData['partId'] as string | undefined;
        if (!partId) return;

        const partDef = this.assemblyConfig.blueprint.parts.find(
          (p) => p.id === partId
        );
        if (!partDef) return;

        const missingPrereq = partDef.prerequisites.find(
          (req) => !this.assemblyConfig!.assembledIds.includes(req)
        );
        if (missingPrereq) {
          const reqPart = this.assemblyConfig.blueprint.parts.find(
            (p) => p.id === missingPrereq
          );
          this.callbacks.onAssemblyRejected?.(
            `먼저 ${reqPart?.name ?? '기초 부품'}을(를) 조립해 주세요.`
          );
          return;
        }

        const partGroup = this.currentModel.partGroups[partId];
        const bounds = this.currentModel.partBounds[partId];
        if (!partGroup || !bounds) return;

        this.activeStagePointerId = e.pointerId;
        this.draggingPartId = partId;
        this.orbit.setDragLocked(true);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }

        this.dragPlane.set(new THREE.Vector3(0, 1, 0), -bounds.center.y);
        partGroup.scale.setScalar(1);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragIntersect)) {
          partGroup.position.set(
            THREE.MathUtils.clamp(
              this.dragIntersect.x - bounds.center.x,
              -1.8,
              1.8
            ),
            0,
            THREE.MathUtils.clamp(
              this.dragIntersect.z - bounds.center.z,
              -1.5,
              1.5
            )
          );
        }
        this.showAssemblyGhost(partId);
        return;
      }

      if (
        this.interactionMode === 'paint' &&
        this.currentModel &&
        this.paintConfig.selectedPartId
      ) {
        const targetGroup =
          this.currentModel.partGroups[this.paintConfig.selectedPartId];
        if (!targetGroup) return;

        const hits = this.raycaster.intersectObject(targetGroup, true);
        const hit = hits[0];
        if (!hit) return;

        this.activeStagePointerId = e.pointerId;
        this.paintStrokeStarted = false;
        this.lastPaintScreenPos = { x: e.clientX, y: e.clientY };
        this.orbit.setDragLocked(true);

        (this.brushMarker.material as THREE.MeshBasicMaterial).color.set(
          this.paintConfig.targetHex
        );
        this.brushMarker.position.copy(hit.point);
        this.brushMarker.visible = true;

        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (
        this.interactionMode === 'diorama' &&
        this.pendingPlacement &&
        this.dioramaSaveState &&
        this.activeStagePointerId === null
      ) {
        this.updateNdc(e.clientX, e.clientY);
        const hits = this.raycaster.intersectObject(
          this.dioramaBoard.boardSurfaceMesh,
          false
        );
        const hit = hits[0];
        if (hit) {
          const ev = this.dioramaBoard.evaluateBoardPoint(
            hit.point,
            this.dioramaSaveState,
            this.pendingPlacement
          );
          this.dioramaBoard.showPlacementFootprintPreview(
            ev.wx,
            ev.wz,
            this.pendingPlacement.placementType,
            this.pendingPlacement.blueprintId,
            ev.ok
          );
        } else {
          this.dioramaBoard.clearHoverPreview();
        }
        return;
      }

      if (this.activeStagePointerId !== e.pointerId) return;

      this.updateNdc(e.clientX, e.clientY);

      if (
        this.interactionMode === 'diorama' &&
        this.draggingPlacementId &&
        this.dioramaSaveState
      ) {
        const placement =
          this.dioramaSaveState.placements[this.draggingPlacementId];
        if (!placement) return;
        if (this.raycaster.ray.intersectPlane(this.dioramaPlane, this.dragIntersect)) {
          const ev = this.dioramaBoard.evaluateBoardPoint(
            this.dragIntersect,
            this.dioramaSaveState,
            {
              placementId: placement.id,
              blueprintId: placement.blueprintId,
              placementType: placement.placementType,
              rotationDeg: placement.rotationDeg
            }
          );
          this.lastDioramaDragTarget = { x: ev.x, z: ev.z };
          this.dioramaBoard.showPlacementFootprintPreview(
            ev.wx,
            ev.wz,
            placement.placementType,
            placement.blueprintId,
            ev.ok
          );
        }
        return;
      }

      if (this.interactionMode === 'cut') {
        const hits = this.raycaster.intersectObject(
          this.cuttingBoard.sheetMesh,
          false
        );
        const hit = hits[0];
        if (!hit?.uv) return;
        const res = this.cuttingBoard.moveStroke(hit.uv);
        this.callbacks.onCutProgress?.(
          this.cuttingPartId,
          res.ratio,
          res.completed
        );
        return;
      }

      if (
        this.interactionMode === 'assemble' &&
        this.draggingPartId &&
        this.currentModel
      ) {
        const partGroup = this.currentModel.partGroups[this.draggingPartId];
        const bounds = this.currentModel.partBounds[this.draggingPartId];
        if (!partGroup || !bounds) return;

        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragIntersect)) {
          const dx = THREE.MathUtils.clamp(
            this.dragIntersect.x - bounds.center.x,
            -1.8,
            1.8
          );
          const dz = THREE.MathUtils.clamp(
            this.dragIntersect.z - bounds.center.z,
            -1.5,
            1.5
          );
          partGroup.position.set(dx, 0, dz);

          const nearSnap = Math.hypot(dx, dz) <= SNAP_DISTANCE_THRESHOLD;
          this.ghostMaterial.opacity = nearSnap ? 0.6 : 0.34;
        }
        return;
      }

      if (
        this.interactionMode === 'paint' &&
        this.currentModel &&
        this.paintConfig.selectedPartId &&
        this.lastPaintScreenPos
      ) {
        const targetGroup =
          this.currentModel.partGroups[this.paintConfig.selectedPartId];
        if (!targetGroup) return;

        const moveDist = Math.hypot(
          e.clientX - this.lastPaintScreenPos.x,
          e.clientY - this.lastPaintScreenPos.y
        );
        this.lastPaintScreenPos = { x: e.clientX, y: e.clientY };

        const hits = this.raycaster.intersectObject(targetGroup, true);
        const hit = hits[0];
        if (!hit) {
          this.brushMarker.visible = false;
          return;
        }

        this.brushMarker.position.copy(hit.point);
        this.brushMarker.visible = true;

        if (moveDist < 2.5) return;

        const delta = Math.min(0.16, moveDist * 0.003);
        this.callbacks.onPaintStroke?.(
          this.paintConfig.selectedPartId,
          delta,
          !this.paintStrokeStarted
        );
        this.paintStrokeStarted = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.activeStagePointerId !== e.pointerId) return;

      if (
        this.interactionMode === 'diorama' &&
        this.draggingPlacementId &&
        this.lastDioramaDragTarget
      ) {
        const pId = this.draggingPlacementId;
        const target = this.lastDioramaDragTarget;
        this.dioramaBoard.clearHoverPreview();
        this.callbacks.onDioramaMovePlacement?.(pId, target.x, target.z);
      } else if (this.interactionMode === 'cut') {
        this.cuttingBoard.endStroke();
      } else if (
        this.interactionMode === 'assemble' &&
        this.draggingPartId &&
        this.currentModel
      ) {
        const partId = this.draggingPartId;
        const partGroup = this.currentModel.partGroups[partId];
        if (partGroup) {
          const distToTarget = Math.hypot(
            partGroup.position.x,
            partGroup.position.z
          );
          if (distToTarget <= SNAP_DISTANCE_THRESHOLD) {
            partGroup.position.set(0, 0, 0);
            partGroup.scale.setScalar(1);
            this.clearAssemblyGhost();
            this.callbacks.onPartAssembled?.(partId);
          } else {
            this.restorePartToTray(partId);
            this.callbacks.onAssemblyRejected?.(
              '반투명 녹색 가이드 위에 부품을 겹쳐 놓으면 결합됩니다.'
            );
          }
        }
      } else if (this.interactionMode === 'paint') {
        this.brushMarker.visible = false;
        this.callbacks.onPaintStrokeEnd?.();
      }

      this.releaseStagePointer(e.pointerId);
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (this.activeStagePointerId !== e.pointerId) return;
      this.cancelActiveStageInteraction();
    };

    const onBlur = () => {
      this.cancelActiveStageInteraction();
    };

    canvas.addEventListener('pointerdown', onPointerDown, true);
    canvas.addEventListener('pointermove', onPointerMove, true);
    canvas.addEventListener('pointerup', onPointerUp, true);
    canvas.addEventListener('pointercancel', onPointerCancel, true);
    window.addEventListener('blur', onBlur);
  }

  private releaseStagePointer(pointerId: number): void {
    if (this.renderer.domElement.hasPointerCapture?.(pointerId)) {
      try {
        this.renderer.domElement.releasePointerCapture(pointerId);
      } catch {
        // Ignore
      }
    }
    this.activeStagePointerId = null;
    this.draggingPartId = null;
    this.draggingPlacementId = null;
    this.lastDioramaDragTarget = null;
    this.paintStrokeStarted = false;
    this.lastPaintScreenPos = null;
    this.brushMarker.visible = false;
    this.ghostMaterial.opacity = 0.36;
    this.orbit.setDragLocked(false);
    if (this.interactionMode === 'assemble') {
      this.showAssemblyGhost(this.assemblyConfig?.selectedPartId ?? null);
    } else {
      this.clearAssemblyGhost();
    }
  }

  private cancelActiveStageInteraction(): void {
    if (this.draggingPartId) {
      this.restorePartToTray(this.draggingPartId);
    }
    this.cuttingBoard.endStroke();
    this.dioramaBoard.clearHoverPreview();
    this.brushMarker.visible = false;
    if (this.activeStagePointerId !== null) {
      this.releaseStagePointer(this.activeStagePointerId);
    } else {
      this.orbit.setDragLocked(false);
    }
  }

  private restorePartToTray(partId: string): void {
    const group = this.currentModel?.partGroups[partId];
    const rest = this.trayRestTransforms.get(partId);
    if (group && rest) {
      group.position.copy(rest.pos);
      group.scale.setScalar(rest.scale);
    }
  }

  private clearAssemblyGhost(): void {
    while (this.ghostAnchor.children.length > 0) {
      this.ghostAnchor.remove(this.ghostAnchor.children[0]!);
    }
  }

  private showAssemblyGhost(partId: string | null): void {
    this.clearAssemblyGhost();
    if (!partId || !this.currentModel) return;
    if (this.assemblyConfig?.assembledIds.includes(partId)) return;

    const source = this.currentModel.partGroups[partId];
    if (!source) return;

    const clone = source.clone(true);
    clone.position.set(0, 0, 0);
    clone.scale.setScalar(1);
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = this.ghostMaterial;
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    this.ghostAnchor.add(clone);
  }

  private applyAssemblyLayout(): void {
    if (!this.currentModel || !this.assemblyConfig) return;
    this.trayRestTransforms.clear();

    for (const part of this.assemblyConfig.blueprint.parts) {
      const group = this.currentModel.partGroups[part.id];
      const bounds = this.currentModel.partBounds[part.id];
      if (!group || !bounds) continue;

      if (this.assemblyConfig.assembledIds.includes(part.id)) {
        group.position.set(0, 0, 0);
        group.scale.setScalar(1);
      } else {
        const slot =
          ASSEMBLY_TRAY_SLOTS[part.id] ?? new THREE.Vector3(1.2, 0.02, 0.6);
        const trayScale = 0.44;
        const pos = new THREE.Vector3(
          slot.x - bounds.center.x * trayScale,
          0.02 - bounds.minY * trayScale,
          slot.z - bounds.center.z * trayScale
        );
        group.position.copy(pos);
        group.scale.setScalar(trayScale);
        this.trayRestTransforms.set(part.id, { pos: pos.clone(), scale: trayScale });
      }
    }

    this.showAssemblyGhost(this.assemblyConfig.selectedPartId);
  }

  updatePartPaintColorInPlace(
    partId: string,
    progress: number,
    targetHex: string
  ): void {
    this.currentModel?.setPartPaintVisual(partId, progress, targetHex);
    this.renderNow();
  }

  setWorkshopLevel(level: number): void {
    this.workshopLevel = level;
    const isWorkshopMode =
      this.interactionMode !== 'diorama' &&
      this.interactionMode !== 'dioramaView';
    this.workshopLv2Group.visible = isWorkshopMode && level >= 2;
    this.workshopLv3Group.visible = isWorkshopMode && level >= 3;
  }

  setInteractionMode(
    mode: SceneInteractionMode,
    viewPreset?: CameraViewPreset
  ): void {
    const modeChanged = this.interactionMode !== mode;
    this.cancelActiveStageInteraction();
    this.interactionMode = mode;

    const isCutting = mode === 'cut';
    const isDiorama = mode === 'diorama' || mode === 'dioramaView';

    this.cuttingBoard.group.visible = isCutting;
    this.dioramaBoard.group.visible = isDiorama;
    this.deskSurfaceGroup.visible = !isDiorama;
    this.workshopLv2Group.visible = !isDiorama && this.workshopLevel >= 2;
    this.workshopLv3Group.visible = !isDiorama && this.workshopLevel >= 3;
    this.modelAnchor.visible = !isCutting && !isDiorama;

    if (mode !== 'assemble') {
      this.clearAssemblyGhost();
    }
    if (!isDiorama) {
      this.dioramaBoard.clearHoverPreview();
      this.pendingPlacement = null;
    }

    if (viewPreset) {
      this.orbit.setViewPreset(viewPreset);
    } else if (modeChanged) {
      if (mode === 'cut') this.orbit.setViewPreset('topDown');
      else if (mode === 'assemble' || mode === 'paint') {
        this.orbit.setViewPreset('closeUp');
      } else if (isDiorama) {
        this.orbit.setViewPreset('diorama');
      } else {
        this.orbit.setViewPreset('default');
      }
    }
  }

  syncDiorama(
    params: DioramaSyncParams,
    pending: PendingDioramaPlacement | null
  ): void {
    this.dioramaSaveState = params.saveState;
    this.pendingPlacement = pending;
    if (!pending) {
      this.dioramaBoard.clearHoverPreview();
    }
    this.dioramaBoard.sync(params);
    this.renderNow();
  }

  showPropPreview(propId: string): void {
    this.clearModels();
    const built = buildPropOrTerrainModel(propId, this.materialFactory);
    built.root.scale.setScalar(1.65);
    this.modelAnchor.add(built.root);
    this.currentPropModel = built;
    this.renderNow();
  }

  private clearModels(): void {
    if (this.currentModel) {
      this.modelAnchor.remove(this.currentModel.root);
      this.currentModel.dispose();
      this.currentModel = null;
    }
    if (this.currentPropModel) {
      this.modelAnchor.remove(this.currentPropModel.root);
      this.currentPropModel.dispose();
      this.currentPropModel = null;
    }
  }

  loadCuttingPart(snapshot: CuttingBoardSnapshot): void {
    this.cuttingPartId = snapshot.partId;
    this.cuttingBoard.loadPart(snapshot);
  }

  setAssemblyConfig(config: AssemblyStageConfig): void {
    this.assemblyConfig = config;
    if (this.interactionMode === 'assemble') {
      this.applyAssemblyLayout();
    }
  }

  setPaintConfig(config: PaintStageConfig): void {
    this.paintConfig = config;
  }

  private bindLifecycleEvents(options: WorkshopSceneOptions): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.stopLoop();
      options.onContextLost();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.startLoop();
      options.onContextRestored();
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleWindowResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private readonly handleWindowResize = (): void => {
    this.resize();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.stopLoop();
    } else if (!this.disposed) {
      this.startLoop();
    }
  };

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const dprCap = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));

    const shadowsOn = quality !== 'low';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.keyLight.castShadow = shadowsOn;
    this.resize();
  }

  setInputEnabled(enabled: boolean): void {
    this.orbit.setInputEnabled(enabled);
    if (!enabled) {
      this.cancelActiveStageInteraction();
    }
  }

  zoomIn(): void {
    this.orbit.zoomBy(-0.55);
  }

  zoomOut(): void {
    this.orbit.zoomBy(0.55);
  }

  rotateStep(direction: -1 | 1): void {
    this.orbit.rotateBy(direction * (Math.PI / 4), 0);
  }

  resetCamera(): void {
    if (this.interactionMode === 'cut') {
      this.orbit.setViewPreset('topDown');
    } else if (
      this.interactionMode === 'assemble' ||
      this.interactionMode === 'paint'
    ) {
      this.orbit.setViewPreset('closeUp');
    } else if (
      this.interactionMode === 'diorama' ||
      this.interactionMode === 'dioramaView'
    ) {
      this.orbit.setViewPreset('diorama');
    } else {
      this.orbit.setViewPreset('default');
    }
  }

  getCameraState(): DioramaCameraState {
    return this.orbit.getCameraState();
  }

  applyCameraState(camera: DioramaCameraState): void {
    this.orbit.setCameraState(camera);
    this.renderNow();
  }

  updateHousePreview(input: HouseBuildInput): SceneMetrics {
    this.clearModels();

    const built = this.modelFactory.buildHouseModel(input);
    this.modelAnchor.add(built.root);
    this.currentModel = built;

    if (this.interactionMode === 'assemble' && this.assemblyConfig) {
      this.applyAssemblyLayout();
    }

    this.renderNow();

    return {
      triangleCount: built.triangleCount,
      drawCalls: this.renderer.info.render.calls
    };
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const dprCap =
      this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private renderNow(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed) return;
    const tick = () => {
      if (this.disposed) return;
      this.renderNow();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleWindowResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.clearModels();
    this.cuttingBoard.dispose();
    this.dioramaBoard.dispose();
    this.ghostMaterial.dispose();
    for (const geo of this.deskGeometries) geo.dispose();
    for (const mat of this.deskMaterials) mat.dispose();
    this.materialFactory.dispose();
    this.textures.dispose();
    this.orbit.dispose();
    this.renderer.dispose();
  }
}
