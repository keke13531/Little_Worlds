import * as THREE from 'three';
import type {
  BlueprintDef,
  ColorDef,
  FinishSelection,
  MaterialDef,
  MaterialPresetId,
  PartSelection
} from '../domain/types.ts';
import type { MaterialFactory } from './materialFactory.ts';

export interface HouseBuildInput {
  blueprint: BlueprintDef;
  selections: Record<string, PartSelection>;
  finishSelections?: FinishSelection;
  materialsById: Record<string, MaterialDef>;
  colorsById: Record<string, ColorDef>;
  highlightedPartId?: string | null;
  paintProgress?: Record<string, number>;
}

export interface PartBoundsInfo {
  center: THREE.Vector3;
  minY: number;
}

export interface BuiltHouseModel {
  root: THREE.Group;
  partGroups: Record<string, THREE.Group>;
  partBounds: Record<string, PartBoundsInfo>;
  finishGroup: THREE.Group | null;
  triangleCount: number;
  minY: number;
  setPartPaintVisual: (partId: string, progress: number, targetHex: string) => void;
  dispose: () => void;
}

interface BuildingDimensions {
  baseW: number;
  baseD: number;
  houseW: number;
  houseD: number;
  eaveH: number;
  peakH: number;
  bodyOffsetX: number;
}

const UNPAINTED_BASE_HEX: Record<MaterialPresetId, string> = {
  paper_card: '#d4c3a7',
  paper_corrugated: '#bd9d76',
  paper_kraft: '#bf9f76',
  paper_embossed: '#ddd2c0',
  wood_balsa: '#a78965',
  clay_matte: '#c69d88',
  foliage_sponge: '#8fa17e',
  fabric_linen: '#d2c7b4',
  paint: '#d4c3a7'
};

function getBuildingDimensions(blueprintId: string): BuildingDimensions {
  if (blueprintId === 'bakery') {
    return {
      baseW: 2.42,
      baseD: 1.8,
      houseW: 1.56,
      houseD: 1.14,
      eaveH: 0.9,
      peakH: 1.44,
      bodyOffsetX: 0.14
    };
  }
  if (blueprintId === 'florist') {
    return {
      baseW: 2.38,
      baseD: 1.82,
      houseW: 1.18,
      houseD: 1.18,
      eaveH: 0.88,
      peakH: 1.52,
      bodyOffsetX: -0.28
    };
  }
  if (blueprintId === 'cafe') {
    return {
      baseW: 2.48,
      baseD: 1.88,
      houseW: 1.44,
      houseD: 1.06,
      eaveH: 0.92,
      peakH: 1.38,
      bodyOffsetX: -0.2
    };
  }
  if (blueprintId === 'bookshop') {
    return {
      baseW: 2.34,
      baseD: 1.84,
      houseW: 1.24,
      houseD: 1.16,
      eaveH: 1.14,
      peakH: 1.72,
      bodyOffsetX: 0.12
    };
  }
  return {
    baseW: 2.15,
    baseD: 1.75,
    houseW: 1.36,
    houseD: 1.12,
    eaveH: 0.76,
    peakH: 1.34,
    bodyOffsetX: 0
  };
}

function countGroupTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const index = obj.geometry.getIndex();
      if (index) {
        tris += index.count / 3;
      } else {
        const pos = obj.geometry.getAttribute('position');
        if (pos) tris += pos.count / 3;
      }
    }
  });
  return Math.round(tris);
}

function assignBoardMaterials(
  faceMat: THREE.Material,
  edgeMat: THREE.Material,
  primaryAxis: 'y' | 'z' | 'x' = 'y'
): THREE.Material[] {
  if (primaryAxis === 'y') {
    return [edgeMat, edgeMat, faceMat, faceMat, edgeMat, edgeMat];
  }
  if (primaryAxis === 'z') {
    return [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat];
  }
  return [faceMat, faceMat, edgeMat, edgeMat, edgeMat, edgeMat];
}

function createGableWallGeometry(
  width: number,
  eaveHeight: number,
  peakHeight: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const halfW = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(halfW, eaveHeight);
  shape.lineTo(0, peakHeight);
  shape.lineTo(-halfW, eaveHeight);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false
  });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

function computePartTintColor(
  rawHex: string,
  targetHex: string,
  progress: number,
  isCutEdge: boolean,
  presetId: MaterialPresetId
): THREE.Color {
  const clamped = Math.max(0, Math.min(1, progress));
  const color = new THREE.Color(rawHex).lerp(
    new THREE.Color(targetHex),
    clamped
  );
  if (isCutEdge) {
    const coreTone =
      presetId === 'wood_balsa'
        ? new THREE.Color('#c7ac89')
        : new THREE.Color('#dfd0b6');
    color.lerp(coreTone, 0.52).multiplyScalar(0.92);
  }
  return color;
}

/**
 * 도안 + 부위별 재료·색상·마감 설정으로 각 건물(주택·빵집·꽃집)의 고유 실루엣과 판재 접합부를 조립한다.
 */
export class ModelFactory {
  private readonly materialFactory: MaterialFactory;

  constructor(materialFactory: MaterialFactory) {
    this.materialFactory = materialFactory;
  }

  buildHouseModel(input: HouseBuildInput): BuiltHouseModel {
    const {
      blueprint,
      selections,
      finishSelections,
      materialsById,
      colorsById,
      highlightedPartId,
      paintProgress
    } = input;

    const dims = getBuildingDimensions(blueprint.id);
    const geometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.MeshStandardMaterial[] = [];
    const partPaintControllers = new Map<
      string,
      {
        face: THREE.MeshStandardMaterial;
        edge: THREE.MeshStandardMaterial;
        rawHex: string;
        presetId: MaterialPresetId;
      }
    >();

    const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
      geometries.push(geo);
      return geo;
    };

    const isPaintingStage = paintProgress !== undefined;

    const resolvePartMaterials = (partId: string) => {
      const partDef = blueprint.parts.find((p) => p.id === partId);
      const sel = selections[partId];
      const matDef =
        materialsById[
          sel?.materialId ?? partDef?.defaultMaterialId ?? 'mat_paper_card'
        ];
      const presetId: MaterialPresetId =
        matDef?.materialPresetId ?? 'paper_card';
      const colorDef = sel?.colorId ? colorsById[sel.colorId] : undefined;

      const rawHex = isPaintingStage
        ? UNPAINTED_BASE_HEX[presetId]
        : (matDef?.swatchHex ?? '#e8dcc5');
      const targetHex =
        partDef?.paintable && colorDef ? colorDef.hex : rawHex;
      const progress = isPaintingStage
        ? partDef?.paintable
          ? (paintProgress[partId] ?? 0)
          : 1
        : 1;

      const highlighted = !isPaintingStage && highlightedPartId === partId;

      if (isPaintingStage && partDef?.paintable) {
        const face = this.materialFactory
          .getCraftMaterial(presetId, '#ffffff', {
            isCutEdge: false,
            highlighted: false
          })
          .clone();
        const edge = this.materialFactory
          .getCraftMaterial(presetId, '#ffffff', {
            isCutEdge: true,
            highlighted: false
          })
          .clone();

        face.color.copy(
          computePartTintColor(rawHex, targetHex, progress, false, presetId)
        );
        edge.color.copy(
          computePartTintColor(rawHex, targetHex, progress, true, presetId)
        );
        ownedMaterials.push(face, edge);
        partPaintControllers.set(partId, {
          face,
          edge,
          rawHex,
          presetId
        });
        return { face, edge };
      }

      const blendedColor = computePartTintColor(
        rawHex,
        targetHex,
        progress,
        false,
        presetId
      );
      const hexStr = `#${blendedColor.getHexString()}`;

      return {
        face: this.materialFactory.getCraftMaterial(presetId, hexStr, {
          isCutEdge: false,
          highlighted
        }),
        edge: this.materialFactory.getCraftMaterial(presetId, hexStr, {
          isCutEdge: true,
          highlighted
        })
      };
    };

    const root = new THREE.Group();
    root.name = blueprint.id;
    const partGroups: Record<string, THREE.Group> = {};

    const wallThickness = 0.055;
    const { houseW, houseD, eaveH, peakH, bodyOffsetX } = dims;
    const floorY = 0.13;

    // 1. 바닥판 (part_base)
    const baseGroup = new THREE.Group();
    baseGroup.name = 'part_base';
    baseGroup.userData['partId'] = 'part_base';
    const baseMats = resolvePartMaterials('part_base');
    const basePlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(dims.baseW, 0.08, dims.baseD)),
      assignBoardMaterials(baseMats.face, baseMats.edge, 'y')
    );
    basePlate.position.set(0, 0.04, 0);
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    baseGroup.add(basePlate);

    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(houseW + 0.14, 0.05, houseD + 0.14)),
      assignBoardMaterials(baseMats.face, baseMats.edge, 'y')
    );
    plinth.position.set(bodyOffsetX, 0.105, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    baseGroup.add(plinth);

    if (blueprint.id === 'bakery') {
      // 빵집 좌측 화덕 부속실 기단
      const ovenBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.46, 0.05, 0.78)),
        assignBoardMaterials(baseMats.face, baseMats.edge, 'y')
      );
      ovenBase.position.set(bodyOffsetX - houseW / 2 - 0.21, 0.105, -0.06);
      ovenBase.castShadow = true;
      ovenBase.receiveShadow = true;
      baseGroup.add(ovenBase);
    } else if (blueprint.id === 'florist') {
      // 꽃집 우측 온실 날개 기단
      const wingBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.68, 0.05, 0.94)),
        assignBoardMaterials(baseMats.face, baseMats.edge, 'y')
      );
      wingBase.position.set(bodyOffsetX + houseW / 2 + 0.32, 0.105, -0.04);
      wingBase.castShadow = true;
      wingBase.receiveShadow = true;
      baseGroup.add(wingBase);
    } else if (blueprint.id === 'cafe') {
      // 카페 우측 목재 테라스 데크 기단
      const terraceDeck = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.76, 0.06, 1.16)),
        assignBoardMaterials(baseMats.face, baseMats.edge, 'y')
      );
      terraceDeck.position.set(bodyOffsetX + houseW / 2 + 0.36, 0.108, 0.06);
      terraceDeck.castShadow = true;
      terraceDeck.receiveShadow = true;
      baseGroup.add(terraceDeck);
    } else if (blueprint.id === 'bookshop') {
      // 서점 좌측 베이 윈도우 돌출부 기단
      const bayBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.42, 0.05, 0.78)),
        assignBoardMaterials(baseMats.face, baseMats.edge, 'y')
      );
      bayBase.position.set(bodyOffsetX - houseW / 2 - 0.18, 0.105, 0.04);
      bayBase.castShadow = true;
      bayBase.receiveShadow = true;
      baseGroup.add(bayBase);
    }

    root.add(baseGroup);
    partGroups['part_base'] = baseGroup;

    // 2. 벽체 (part_walls)
    const wallsGroup = new THREE.Group();
    wallsGroup.name = 'part_walls';
    wallsGroup.userData['partId'] = 'part_walls';
    const wallMats = resolvePartMaterials('part_walls');

    const gableGeo = trackGeo(
      createGableWallGeometry(houseW, eaveH, peakH, wallThickness)
    );
    const frontWall = new THREE.Mesh(gableGeo, [wallMats.face, wallMats.edge]);
    frontWall.position.set(bodyOffsetX, floorY, houseD / 2 - wallThickness / 2);
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;
    wallsGroup.add(frontWall);

    const backWall = new THREE.Mesh(gableGeo, [wallMats.face, wallMats.edge]);
    backWall.position.set(bodyOffsetX, floorY, -houseD / 2 + wallThickness / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    wallsGroup.add(backWall);

    const sideWallLen = houseD - wallThickness * 2;
    const sideWallGeo = trackGeo(
      new THREE.BoxGeometry(wallThickness, eaveH, sideWallLen)
    );
    const sideWallMatArray = assignBoardMaterials(
      wallMats.face,
      wallMats.edge,
      'x'
    );

    const leftWall = new THREE.Mesh(sideWallGeo, sideWallMatArray);
    leftWall.position.set(
      bodyOffsetX - houseW / 2 + wallThickness / 2 + 0.012,
      floorY + eaveH / 2,
      0
    );
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    wallsGroup.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, sideWallMatArray);
    rightWall.position.set(
      bodyOffsetX + houseW / 2 - wallThickness / 2 - 0.012,
      floorY + eaveH / 2,
      0
    );
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    wallsGroup.add(rightWall);

    if (blueprint.id === 'bakery') {
      // 빵집 좌측 화덕 부속실 벽체 + 지붕 도머(다락창) 벽체
      const annexH = 0.56;
      const annexBox = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.42, annexH, 0.72)),
        assignBoardMaterials(wallMats.face, wallMats.edge, 'x')
      );
      annexBox.position.set(
        bodyOffsetX - houseW / 2 - 0.19,
        floorY + annexH / 2,
        -0.06
      );
      annexBox.castShadow = true;
      annexBox.receiveShadow = true;
      wallsGroup.add(annexBox);

      const dormerWall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.38, 0.26, 0.28)),
        assignBoardMaterials(wallMats.face, wallMats.edge, 'z')
      );
      dormerWall.position.set(bodyOffsetX - 0.24, floorY + eaveH + 0.22, 0.28);
      dormerWall.castShadow = true;
      wallsGroup.add(dormerWall);
    } else if (blueprint.id === 'florist') {
      // 꽃집 우측 온실 날개 하부 판재 난간
      const dwarfWall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.62, 0.24, 0.88)),
        assignBoardMaterials(wallMats.face, wallMats.edge, 'x')
      );
      dwarfWall.position.set(
        bodyOffsetX + houseW / 2 + 0.3,
        floorY + 0.12,
        -0.04
      );
      dwarfWall.castShadow = true;
      dwarfWall.receiveShadow = true;
      wallsGroup.add(dwarfWall);
    } else if (blueprint.id === 'cafe') {
      // 카페 우측 로스팅실 반층 벽체
      const roasteryBox = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.58, 0.62, 0.64)),
        assignBoardMaterials(wallMats.face, wallMats.edge, 'x')
      );
      roasteryBox.position.set(
        bodyOffsetX + houseW / 2 + 0.27,
        floorY + 0.31,
        -0.18
      );
      roasteryBox.castShadow = true;
      roasteryBox.receiveShadow = true;
      wallsGroup.add(roasteryBox);
    } else if (blueprint.id === 'bookshop') {
      // 서점 좌측 다락 베이 확장실 + 전면 2층 박공 처마 벨트
      const studyBay = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.38, 0.72, 0.7)),
        assignBoardMaterials(wallMats.face, wallMats.edge, 'x')
      );
      studyBay.position.set(
        bodyOffsetX - houseW / 2 - 0.16,
        floorY + 0.36,
        0.04
      );
      studyBay.castShadow = true;
      studyBay.receiveShadow = true;
      wallsGroup.add(studyBay);

      const dormerWall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.42, 0.32, 0.3)),
        assignBoardMaterials(wallMats.face, wallMats.edge, 'z')
      );
      dormerWall.position.set(bodyOffsetX, floorY + eaveH + 0.24, 0.3);
      dormerWall.castShadow = true;
      wallsGroup.add(dormerWall);
    }

    root.add(wallsGroup);
    partGroups['part_walls'] = wallsGroup;

    // 3. 박공 지붕 (part_roof)
    const roofGroup = new THREE.Group();
    roofGroup.name = 'part_roof';
    roofGroup.userData['partId'] = 'part_roof';
    const roofMats = resolvePartMaterials('part_roof');
    const slopeRise = peakH - eaveH;
    const slopeRun = houseW / 2;
    const slopeAngle = Math.atan2(slopeRise, slopeRun);
    const slopeLength = Math.hypot(slopeRise, slopeRun) + 0.22;
    const roofDepth = houseD + 0.26;
    const roofThickness = 0.045;
    const peakWorldY = floorY + peakH + 0.028;

    const roofBoardGeo = trackGeo(
      new THREE.BoxGeometry(slopeLength, roofThickness, roofDepth)
    );
    const roofMatArray = assignBoardMaterials(
      roofMats.face,
      roofMats.edge,
      'y'
    );

    const createRoofSlope = (side: -1 | 1) => {
      const slopeGroup = new THREE.Group();
      const board = new THREE.Mesh(roofBoardGeo, roofMatArray);
      board.castShadow = true;
      board.receiveShadow = true;
      slopeGroup.add(board);

      for (let layer = 0; layer < 3; layer += 1) {
        const stripGeo = trackGeo(
          new THREE.BoxGeometry(slopeLength * 0.28, 0.018, roofDepth - 0.03)
        );
        const strip = new THREE.Mesh(stripGeo, roofMatArray);
        const offsetAlong = (layer - 1) * (slopeLength * 0.27);
        strip.position.set(side * offsetAlong, roofThickness / 2 + 0.009, 0);
        strip.castShadow = true;
        strip.receiveShadow = true;
        slopeGroup.add(strip);
      }

      const midX =
        bodyOffsetX + side * ((slopeLength / 2 - 0.02) * Math.cos(slopeAngle));
      const midY = peakWorldY - (slopeLength / 2 - 0.02) * Math.sin(slopeAngle);
      slopeGroup.position.set(midX, midY, 0);
      slopeGroup.rotation.z = -side * slopeAngle;
      return slopeGroup;
    };

    roofGroup.add(createRoofSlope(-1));
    roofGroup.add(createRoofSlope(1));

    const ridge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.04, roofDepth + 0.02)),
      roofMatArray
    );
    ridge.position.set(bodyOffsetX, peakWorldY + 0.025, 0);
    ridge.castShadow = true;
    ridge.receiveShadow = true;
    roofGroup.add(ridge);

    if (blueprint.id === 'house_small') {
      // 작은 주택: 현관문 위 소형 경사 처마 지붕
      const porchRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.48, 0.035, 0.34)),
        roofMatArray
      );
      porchRoof.position.set(0.24, floorY + 0.56, houseD / 2 + 0.15);
      porchRoof.rotation.x = 0.28;
      porchRoof.castShadow = true;
      roofGroup.add(porchRoof);
    } else if (blueprint.id === 'bakery') {
      // 빵집: 좌측 화덕 부속실 경사 지붕 + 전면 다락 도머 지붕
      const annexRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.54, 0.04, 0.82)),
        roofMatArray
      );
      annexRoof.position.set(bodyOffsetX - houseW / 2 - 0.21, floorY + 0.62, -0.06);
      annexRoof.rotation.z = 0.32;
      annexRoof.castShadow = true;
      roofGroup.add(annexRoof);

      const dormerRoofL = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.26, 0.035, 0.36)),
        roofMatArray
      );
      dormerRoofL.position.set(bodyOffsetX - 0.34, floorY + eaveH + 0.37, 0.28);
      dormerRoofL.rotation.z = 0.48;
      dormerRoofL.castShadow = true;
      const dormerRoofR = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.26, 0.035, 0.36)),
        roofMatArray
      );
      dormerRoofR.position.set(bodyOffsetX - 0.14, floorY + eaveH + 0.37, 0.28);
      dormerRoofR.rotation.z = -0.48;
      dormerRoofR.castShadow = true;
      roofGroup.add(dormerRoofL, dormerRoofR);
    } else if (blueprint.id === 'florist') {
      // 꽃집: 본체 지붕 위 채광 큐폴라(지붕창) + 우측 온실 경사 지붕 틀
      const cupolaRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.36, 0.08, 0.44)),
        roofMatArray
      );
      cupolaRoof.position.set(bodyOffsetX, peakWorldY + 0.11, 0);
      cupolaRoof.castShadow = true;
      roofGroup.add(cupolaRoof);

      const wingRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.74, 0.035, 0.96)),
        roofMatArray
      );
      wingRoof.position.set(bodyOffsetX + houseW / 2 + 0.32, floorY + 0.66, -0.04);
      wingRoof.rotation.z = -0.34;
      wingRoof.castShadow = true;
      roofGroup.add(wingRoof);
    } else if (blueprint.id === 'cafe') {
      // 카페: 우측 로스팅실 경사 지붕 + 테라스 퍼골라 목재 들보
      const roasteryRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.68, 0.04, 0.74)),
        roofMatArray
      );
      roasteryRoof.position.set(
        bodyOffsetX + houseW / 2 + 0.28,
        floorY + 0.68,
        -0.18
      );
      roasteryRoof.rotation.z = -0.22;
      roasteryRoof.castShadow = true;
      roofGroup.add(roasteryRoof);

      for (const bz of [0.22, 0.42, 0.58]) {
        const pergolaBeam = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.68, 0.03, 0.045)),
          roofMatArray
        );
        pergolaBeam.position.set(
          bodyOffsetX + houseW / 2 + 0.34,
          floorY + 0.64,
          bz
        );
        pergolaBeam.castShadow = true;
        roofGroup.add(pergolaBeam);
      }
    } else if (blueprint.id === 'bookshop') {
      // 서점: 좌측 열람실 지붕 + 중앙 뾰족 도머 지붕 2면
      const bayRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.48, 0.04, 0.78)),
        roofMatArray
      );
      bayRoof.position.set(
        bodyOffsetX - houseW / 2 - 0.18,
        floorY + 0.76,
        0.04
      );
      bayRoof.rotation.z = 0.36;
      bayRoof.castShadow = true;
      roofGroup.add(bayRoof);

      const dormerL = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.035, 0.38)),
        roofMatArray
      );
      dormerL.position.set(bodyOffsetX - 0.11, floorY + eaveH + 0.41, 0.3);
      dormerL.rotation.z = 0.54;
      dormerL.castShadow = true;
      const dormerR = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.035, 0.38)),
        roofMatArray
      );
      dormerR.position.set(bodyOffsetX + 0.11, floorY + eaveH + 0.41, 0.3);
      dormerR.rotation.z = -0.54;
      dormerR.castShadow = true;
      roofGroup.add(dormerL, dormerR);
    }

    root.add(roofGroup);
    partGroups['part_roof'] = roofGroup;

    // 4. 창틀·문 (part_trim)
    const trimGroup = new THREE.Group();
    trimGroup.name = 'part_trim';
    trimGroup.userData['partId'] = 'part_trim';
    const trimMats = resolvePartMaterials('part_trim');
    const trimMatArray = assignBoardMaterials(
      trimMats.face,
      trimMats.edge,
      'z'
    );
    const winBackingMat = this.materialFactory.getWindowBackingMaterial();

    const doorX = bodyOffsetX + (blueprint.id === 'florist' ? -0.22 : 0.28);
    const doorZ = houseD / 2 + 0.018;
    const doorFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.48, 0.045)),
      trimMatArray
    );
    doorFrame.position.set(doorX, floorY + 0.24, doorZ);
    doorFrame.castShadow = true;
    trimGroup.add(doorFrame);

    const doorPanel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.42, 0.052)),
      [
        trimMats.edge,
        trimMats.edge,
        trimMats.edge,
        trimMats.edge,
        trimMats.face,
        trimMats.edge
      ]
    );
    doorPanel.position.set(doorX, floorY + 0.22, doorZ + 0.005);
    doorPanel.castShadow = true;
    trimGroup.add(doorPanel);

    const doorStep = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.4, 0.04, 0.16)),
      trimMatArray
    );
    doorStep.position.set(doorX, floorY + 0.02, houseD / 2 + 0.08);
    doorStep.castShadow = true;
    trimGroup.add(doorStep);

    if (blueprint.id === 'house_small') {
      // 작은 주택 현관 처마 목재 기둥 2개
      for (const px of [doorX - 0.17, doorX + 0.17]) {
        const post = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.04, 0.5, 0.04)),
          trimMatArray
        );
        post.position.set(px, floorY + 0.27, houseD / 2 + 0.24);
        post.castShadow = true;
        trimGroup.add(post);
      }
    }

    const addWindow = (
      x: number,
      y: number,
      z: number,
      rotY: number,
      w: number,
      h: number,
      withShutters: boolean
    ) => {
      const win = new THREE.Group();
      win.position.set(x, y, z);
      win.rotation.y = rotY;

      const back = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.02)),
        winBackingMat
      );
      back.position.z = 0.005;
      win.add(back);

      const frameDepth = 0.04;
      const bar = 0.036;
      const topBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, bar, frameDepth)),
        trimMatArray
      );
      topBar.position.set(0, h / 2 - bar / 2, 0.012);
      const botBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.04, bar, frameDepth + 0.015)),
        trimMatArray
      );
      botBar.position.set(0, -h / 2 + bar / 2, 0.016);
      const lBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(bar, h, frameDepth)),
        trimMatArray
      );
      lBar.position.set(-w / 2 + bar / 2, 0, 0.012);
      const rBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(bar, h, frameDepth)),
        trimMatArray
      );
      rBar.position.set(w / 2 - bar / 2, 0, 0.012);

      const vMul = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.02, h - 0.04, 0.024)),
        trimMatArray
      );
      vMul.position.set(0, 0, 0.014);
      const hMul = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w - 0.04, 0.02, 0.024)),
        trimMatArray
      );
      hMul.position.set(0, 0, 0.014);

      win.add(topBar, botBar, lBar, rBar, vMul, hMul);

      if (withShutters) {
        const shutterGeo = trackGeo(new THREE.BoxGeometry(0.09, h - 0.02, 0.024));
        const leftShutter = new THREE.Mesh(shutterGeo, trimMatArray);
        leftShutter.position.set(-w / 2 - 0.055, 0, 0.012);
        const rightShutter = new THREE.Mesh(shutterGeo, trimMatArray);
        rightShutter.position.set(w / 2 + 0.055, 0, 0.012);
        win.add(leftShutter, rightShutter);
      }

      win.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
        }
      });
      trimGroup.add(win);
    };

    if (blueprint.id === 'bakery') {
      // 빵집: 넓은 쇼윈도 + 도머창 + 뒷면 창
      addWindow(
        bodyOffsetX - 0.28,
        floorY + 0.42,
        houseD / 2 + 0.005,
        0,
        0.54,
        0.38,
        false
      );
      addWindow(
        bodyOffsetX - 0.24,
        floorY + eaveH + 0.22,
        0.425,
        0,
        0.22,
        0.18,
        false
      );
      addWindow(
        bodyOffsetX + houseW / 2 - 0.012,
        floorY + 0.46,
        0,
        Math.PI / 2,
        0.36,
        0.34,
        false
      );
      addWindow(
        bodyOffsetX,
        floorY + 0.46,
        -houseD / 2 - 0.005,
        Math.PI,
        0.4,
        0.34,
        false
      );
    } else if (blueprint.id === 'florist') {
      // 꽃집: 전면 큰 창 + 다락 창 + 우측 유리 온실 목재 프레임 기둥
      addWindow(
        bodyOffsetX + 0.24,
        floorY + 0.44,
        houseD / 2 + 0.005,
        0,
        0.42,
        0.38,
        false
      );
      addWindow(
        bodyOffsetX,
        floorY + 1.04,
        houseD / 2 + 0.005,
        0,
        0.24,
        0.24,
        false
      );
      addWindow(
        bodyOffsetX - houseW / 2 + 0.012,
        floorY + 0.46,
        0,
        -Math.PI / 2,
        0.34,
        0.34,
        false
      );

      // 우측 온실 창살 기둥들
      const glassMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#c8dde2'),
        transparent: true,
        opacity: 0.42,
        roughness: 0.25,
        metalness: 0
      });
      ownedMaterials.push(glassMat);

      const wingX = bodyOffsetX + houseW / 2 + 0.3;
      const glassBox = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.56, 0.36, 0.82)),
        glassMat
      );
      glassBox.position.set(wingX, floorY + 0.42, -0.04);
      trimGroup.add(glassBox);

      for (const gx of [wingX - 0.28, wingX + 0.28]) {
        for (const gz of [-0.45, -0.04, 0.37]) {
          const mullion = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.04, 0.42, 0.04)),
            trimMatArray
          );
          mullion.position.set(gx, floorY + 0.42, gz);
          mullion.castShadow = true;
          trimGroup.add(mullion);
        }
      }
    } else if (blueprint.id === 'cafe') {
      // 카페: 전면 넓은 커피 바 창 + 2층 다락창 + 우측 테라스 난간 기둥
      addWindow(
        bodyOffsetX - 0.24,
        floorY + 0.44,
        houseD / 2 + 0.005,
        0,
        0.54,
        0.38,
        false
      );
      addWindow(
        bodyOffsetX,
        floorY + 1.04,
        houseD / 2 + 0.005,
        0,
        0.26,
        0.2,
        false
      );
      addWindow(
        bodyOffsetX - houseW / 2 + 0.012,
        floorY + 0.46,
        0,
        -Math.PI / 2,
        0.36,
        0.32,
        false
      );
      addWindow(
        bodyOffsetX,
        floorY + 0.46,
        -houseD / 2 - 0.005,
        Math.PI,
        0.4,
        0.32,
        false
      );

      for (const px of [bodyOffsetX + houseW / 2 + 0.62]) {
        for (const pz of [0.22, 0.56]) {
          const pergolaPost = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.045, 0.54, 0.045)),
            trimMatArray
          );
          pergolaPost.position.set(px, floorY + 0.36, pz);
          pergolaPost.castShadow = true;
          trimGroup.add(pergolaPost);
        }
      }
    } else if (blueprint.id === 'bookshop') {
      // 서점: 1층 진열창 + 2층 서재 창 + 좌측 열람실 큰 창 + 도머 창
      addWindow(
        bodyOffsetX - 0.24,
        floorY + 0.44,
        houseD / 2 + 0.005,
        0,
        0.42,
        0.42,
        false
      );
      addWindow(
        bodyOffsetX,
        floorY + 0.88,
        houseD / 2 + 0.005,
        0,
        0.48,
        0.26,
        false
      );
      addWindow(
        bodyOffsetX,
        floorY + eaveH + 0.24,
        0.45,
        0,
        0.22,
        0.2,
        false
      );
      addWindow(
        bodyOffsetX - houseW / 2 - 0.35,
        floorY + 0.38,
        0.04,
        -Math.PI / 2,
        0.36,
        0.36,
        false
      );
      addWindow(
        bodyOffsetX + houseW / 2 - 0.012,
        floorY + 0.54,
        0,
        Math.PI / 2,
        0.34,
        0.36,
        true
      );
    } else {
      // 작은 주택
      addWindow(-0.26, floorY + 0.42, houseD / 2 + 0.005, 0, 0.34, 0.34, true);
      addWindow(0, floorY + 0.96, houseD / 2 + 0.005, 0, 0.22, 0.22, false);
      addWindow(
        -houseW / 2 + 0.012,
        floorY + 0.44,
        0,
        -Math.PI / 2,
        0.34,
        0.32,
        false
      );
      addWindow(
        houseW / 2 - 0.012,
        floorY + 0.44,
        0,
        Math.PI / 2,
        0.34,
        0.32,
        false
      );
      addWindow(0, floorY + 0.44, -houseD / 2 - 0.005, Math.PI, 0.34, 0.32, false);
    }

    root.add(trimGroup);
    partGroups['part_trim'] = trimGroup;

    // 5. 굴뚝 (part_chimney)
    const chimneyGroup = new THREE.Group();
    chimneyGroup.name = 'part_chimney';
    chimneyGroup.userData['partId'] = 'part_chimney';
    const chimneyMats = resolvePartMaterials('part_chimney');
    const chimneyMatArray = assignBoardMaterials(
      chimneyMats.face,
      chimneyMats.edge,
      'y'
    );

    if (blueprint.id === 'bakery') {
      // 빵집: 좌측 화덕 부속실 위로 높게 솟은 굵은 화덕 굴뚝
      const chX = bodyOffsetX - houseW / 2 - 0.21;
      const chZ = -0.08;
      const chimneyBody = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 1.05, 0.28)),
        chimneyMatArray
      );
      chimneyBody.position.set(chX, floorY + 1.05, chZ);
      chimneyBody.castShadow = true;
      chimneyGroup.add(chimneyBody);

      const chimneyCap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.34, 0.06, 0.34)),
        chimneyMatArray
      );
      chimneyCap.position.set(chX, floorY + 1.59, chZ);
      chimneyCap.castShadow = true;
      chimneyGroup.add(chimneyCap);
    } else if (blueprint.id === 'cafe') {
      // 카페: 우측 로스팅실 위로 솟은 원통형 로스터 배기 연통
      const chX = bodyOffsetX + houseW / 2 + 0.34;
      const chZ = -0.18;
      const pipeBody = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 0.88, 10)),
        chimneyMatArray
      );
      pipeBody.position.set(chX, floorY + 1.04, chZ);
      pipeBody.castShadow = true;
      chimneyGroup.add(pipeBody);

      const pipeCone = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.14, 0.1, 10)),
        chimneyMatArray
      );
      pipeCone.position.set(chX, floorY + 1.52, chZ);
      pipeCone.castShadow = true;
      chimneyGroup.add(pipeCone);
    } else {
      const chX =
        blueprint.id === 'bookshop'
          ? bodyOffsetX + 0.28
          : bodyOffsetX - 0.34;
      const chH =
        blueprint.id === 'bookshop'
          ? 0.58
          : blueprint.id === 'florist'
            ? 0.46
            : 0.56;
      const chY =
        floorY +
        (blueprint.id === 'bookshop'
          ? 1.66
          : blueprint.id === 'florist'
            ? 1.38
            : 1.24);
      const chimneyBody = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.22, chH, 0.22)),
        chimneyMatArray
      );
      chimneyBody.position.set(chX, chY, -0.24);
      chimneyBody.castShadow = true;
      chimneyBody.receiveShadow = true;
      chimneyGroup.add(chimneyBody);

      const chimneyCap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.27, 0.055, 0.27)),
        chimneyMatArray
      );
      chimneyCap.position.set(chX, chY + chH / 2 + 0.025, -0.24);
      chimneyCap.castShadow = true;
      chimneyCap.receiveShadow = true;
      chimneyGroup.add(chimneyCap);
    }

    root.add(chimneyGroup);
    partGroups['part_chimney'] = chimneyGroup;

    // 6. 상점 전면부 (part_shopfront)
    if (blueprint.parts.some((p) => p.id === 'part_shopfront')) {
      const shopGroup = new THREE.Group();
      shopGroup.name = 'part_shopfront';
      shopGroup.userData['partId'] = 'part_shopfront';
      const shopMats = resolvePartMaterials('part_shopfront');
      const shopMatArray = assignBoardMaterials(
        shopMats.face,
        shopMats.edge,
        'y'
      );

      if (blueprint.id === 'bakery') {
        const awningBoard = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.76, 0.035, 0.34)),
          shopMatArray
        );
        awningBoard.position.set(
          bodyOffsetX - 0.26,
          floorY + 0.72,
          houseD / 2 + 0.16
        );
        awningBoard.rotation.x = 0.26;
        awningBoard.castShadow = true;
        shopGroup.add(awningBoard);

        const stripeMat = this.materialFactory.getCraftMaterial(
          'paper_card',
          '#faf6ec',
          { isCutEdge: false }
        );
        for (const sx of [-0.24, 0, 0.24]) {
          const stripe = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.09, 0.015, 0.32)),
            stripeMat
          );
          stripe.position.set(
            bodyOffsetX - 0.26 + sx,
            floorY + 0.736,
            houseD / 2 + 0.16
          );
          stripe.rotation.x = 0.26;
          shopGroup.add(stripe);
        }

        // 측면으로 돌출된 빵집 간판 (실루엣 차별화)
        const signBracket = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.28, 0.03, 0.03)),
          shopMatArray
        );
        signBracket.position.set(
          bodyOffsetX + houseW / 2 + 0.14,
          floorY + 0.78,
          0.32
        );
        shopGroup.add(signBracket);

        const hangingSign = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.22, 0.18, 0.035)),
          shopMatArray
        );
        hangingSign.position.set(
          bodyOffsetX + houseW / 2 + 0.16,
          floorY + 0.66,
          0.32
        );
        hangingSign.castShadow = true;
        shopGroup.add(hangingSign);

        const breadMat = this.materialFactory.getCraftMaterial(
          'clay_matte',
          '#c99457',
          { isCutEdge: false }
        );
        const displayShelf = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.5, 0.04, 0.15)),
          shopMatArray
        );
        displayShelf.position.set(
          bodyOffsetX - 0.28,
          floorY + 0.2,
          houseD / 2 + 0.09
        );
        displayShelf.castShadow = true;
        shopGroup.add(displayShelf);

        for (const bx of [-0.15, 0, 0.15]) {
          const loaf = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.09, 0.055, 0.07)),
            breadMat
          );
          loaf.position.set(
            bodyOffsetX - 0.28 + bx,
            floorY + 0.245,
            houseD / 2 + 0.095
          );
          loaf.castShadow = true;
          shopGroup.add(loaf);
        }
      } else if (blueprint.id === 'florist') {
        const canopy = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.84, 0.035, 0.34)),
          shopMatArray
        );
        canopy.position.set(
          bodyOffsetX + 0.02,
          floorY + 0.72,
          houseD / 2 + 0.16
        );
        canopy.rotation.x = 0.24;
        canopy.castShadow = true;
        shopGroup.add(canopy);

        const woodStandMat = this.materialFactory.getCraftMaterial(
          'wood_balsa',
          '#b59b7b',
          { isCutEdge: false }
        );
        const standBase = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.62, 0.08, 0.24)),
          woodStandMat
        );
        standBase.position.set(
          bodyOffsetX + 0.24,
          floorY + 0.04,
          houseD / 2 + 0.18
        );
        standBase.castShadow = true;
        shopGroup.add(standBase);

        const standTop = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.56, 0.05, 0.14)),
          woodStandMat
        );
        standTop.position.set(
          bodyOffsetX + 0.24,
          floorY + 0.13,
          houseD / 2 + 0.13
        );
        standTop.castShadow = true;
        shopGroup.add(standTop);

        const potMat = this.materialFactory.getCraftMaterial(
          'clay_matte',
          '#c48d79',
          { isCutEdge: false }
        );
        const blossomMat = this.materialFactory.getCraftMaterial(
          'paper_card',
          '#f2d388',
          { isCutEdge: false }
        );

        for (const fx of [-0.18, 0, 0.18]) {
          const px = bodyOffsetX + 0.24 + fx;
          const pot = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.085, 0.06, 0.085)),
            potMat
          );
          pot.position.set(px, floorY + 0.185, houseD / 2 + 0.14);
          pot.castShadow = true;
          shopGroup.add(pot);

          const bush = new THREE.Mesh(
            trackGeo(new THREE.DodecahedronGeometry(0.065, 0)),
            shopMats.face
          );
          bush.position.set(px, floorY + 0.245, houseD / 2 + 0.14);
          bush.castShadow = true;
          shopGroup.add(bush);

          const flower = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.032, 0.032, 0.032)),
            blossomMat
          );
          flower.position.set(px, floorY + 0.305, houseD / 2 + 0.15);
          shopGroup.add(flower);
        }

        // 우측 온실 내부의 덩어리 식생
        const indoorBush = new THREE.Mesh(
          trackGeo(new THREE.DodecahedronGeometry(0.14, 0)),
          shopMats.face
        );
        indoorBush.position.set(
          bodyOffsetX + houseW / 2 + 0.3,
          floorY + 0.32,
          -0.04
        );
        shopGroup.add(indoorBush);
      } else if (blueprint.id === 'cafe') {
        // 카페: 리넨 천 차양막 + 테라스 원형 카페 테이블 + 커피 머그 + 메뉴 입간판
        const linenCanopy = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(1.16, 0.032, 0.38)),
          shopMatArray
        );
        linenCanopy.position.set(
          bodyOffsetX + 0.04,
          floorY + 0.74,
          houseD / 2 + 0.18
        );
        linenCanopy.rotation.x = 0.24;
        linenCanopy.castShadow = true;
        shopGroup.add(linenCanopy);

        const cafeTableMat = this.materialFactory.getCraftMaterial(
          'wood_balsa',
          '#8e6e50',
          { isCutEdge: false }
        );
        const leg = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.035, 0.055, 0.2, 8)),
          cafeTableMat
        );
        leg.position.set(bodyOffsetX + houseW / 2 + 0.34, floorY + 0.13, 0.34);
        leg.castShadow = true;
        shopGroup.add(leg);

        const tabletop = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 10)),
          shopMatArray
        );
        tabletop.position.set(bodyOffsetX + houseW / 2 + 0.34, floorY + 0.24, 0.34);
        tabletop.castShadow = true;
        shopGroup.add(tabletop);

        const cupMat = this.materialFactory.getCraftMaterial(
          'clay_matte',
          '#faf5ea',
          { isCutEdge: false }
        );
        const cup = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.03, 0.024, 0.04, 8)),
          cupMat
        );
        cup.position.set(bodyOffsetX + houseW / 2 + 0.31, floorY + 0.275, 0.33);
        shopGroup.add(cup);

        const signBoard = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.18, 0.26, 0.035)),
          shopMatArray
        );
        signBoard.position.set(
          bodyOffsetX + 0.46,
          floorY + 0.14,
          houseD / 2 + 0.22
        );
        signBoard.rotation.x = -0.18;
        signBoard.castShadow = true;
        shopGroup.add(signBoard);
      } else if (blueprint.id === 'bookshop') {
        // 서점: 진열 책장 + 다채로운 미니어처 책 + 돌출 책 모양 간판
        const canopy = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.84, 0.035, 0.28)),
          shopMatArray
        );
        canopy.position.set(
          bodyOffsetX - 0.18,
          floorY + 0.72,
          houseD / 2 + 0.13
        );
        canopy.rotation.x = 0.22;
        canopy.castShadow = true;
        shopGroup.add(canopy);

        const rack = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.46, 0.22, 0.14)),
          shopMatArray
        );
        rack.position.set(
          bodyOffsetX - 0.24,
          floorY + 0.11,
          houseD / 2 + 0.1
        );
        rack.castShadow = true;
        shopGroup.add(rack);

        const bookColors = ['#a65c48', '#5e7d63', '#c89b54', '#5c7288'];
        bookColors.forEach((hex, idx) => {
          const bookMat = this.materialFactory.getCraftMaterial(
            'paper_card',
            hex,
            { isCutEdge: false }
          );
          const book = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.06, 0.08, 0.09)),
            bookMat
          );
          book.position.set(
            bodyOffsetX - 0.36 + idx * 0.08,
            floorY + 0.26,
            houseD / 2 + 0.1
          );
          book.castShadow = true;
          shopGroup.add(book);
        });

        const signBracket = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.24, 0.03, 0.03)),
          shopMatArray
        );
        signBracket.position.set(
          bodyOffsetX + houseW / 2 + 0.12,
          floorY + 0.94,
          0.26
        );
        shopGroup.add(signBracket);

        const bookSign = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.2, 0.22, 0.04)),
          shopMatArray
        );
        bookSign.position.set(
          bodyOffsetX + houseW / 2 + 0.14,
          floorY + 0.81,
          0.26
        );
        bookSign.castShadow = true;
        shopGroup.add(bookSign);
      }

      root.add(shopGroup);
      partGroups['part_shopfront'] = shopGroup;
    }

    // 7. 선택적 마감 장식 (fin_window_box)
    let finishGroup: THREE.Group | null = null;
    if (finishSelections?.finishOptionId === 'fin_window_box') {
      finishGroup = new THREE.Group();
      finishGroup.name = 'finish_window_box';

      const boxMat = this.materialFactory.getCraftMaterial(
        'wood_balsa',
        '#a5815c',
        { isCutEdge: false }
      );
      const boxEdgeMat = this.materialFactory.getCraftMaterial(
        'wood_balsa',
        '#a5815c',
        { isCutEdge: true }
      );
      const boxX =
        blueprint.id === 'house_small'
          ? -0.26
          : blueprint.id === 'bakery'
            ? bodyOffsetX + 0.28
            : blueprint.id === 'cafe'
              ? bodyOffsetX - 0.24
              : blueprint.id === 'bookshop'
                ? bodyOffsetX - 0.24
                : bodyOffsetX - 0.22;
      const boxZ = houseD / 2 + 0.08;
      const planterBox = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.36, 0.09, 0.12)),
        assignBoardMaterials(boxMat, boxEdgeMat, 'y')
      );
      planterBox.position.set(boxX, floorY + 0.18, boxZ);
      planterBox.castShadow = true;
      finishGroup.add(planterBox);

      const leafMat = this.materialFactory.getCraftMaterial(
        'foliage_sponge',
        '#7e956c',
        { isCutEdge: false }
      );
      const flowerMat = this.materialFactory.getCraftMaterial(
        'paper_card',
        '#e9d8b4',
        { isCutEdge: false }
      );
      for (const ox of [-0.1, 0, 0.1]) {
        const tuft = new THREE.Mesh(
          trackGeo(new THREE.DodecahedronGeometry(0.055, 0)),
          leafMat
        );
        tuft.position.set(boxX + ox, floorY + 0.25, boxZ);
        tuft.castShadow = true;
        finishGroup.add(tuft);

        const blossom = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.025, 0.025, 0.025)),
          flowerMat
        );
        blossom.position.set(boxX + ox, floorY + 0.295, boxZ + 0.01);
        finishGroup.add(blossom);
      }

      root.add(finishGroup);
    }

    const partBounds: Record<string, PartBoundsInfo> = {};
    for (const [partId, group] of Object.entries(partGroups)) {
      group.traverse((obj) => {
        obj.userData['partId'] = partId;
      });
      const box = new THREE.Box3().setFromObject(group);
      const center = new THREE.Vector3();
      box.getCenter(center);
      partBounds[partId] = { center, minY: box.min.y };
    }

    const triangleCount = countGroupTriangles(root);

    const box = new THREE.Box3().setFromObject(root);
    return {
      root,
      partGroups,
      partBounds,
      finishGroup,
      triangleCount,
      minY: box.min.y,
      setPartPaintVisual: (partId, progress, targetHex) => {
        const ctrl = partPaintControllers.get(partId);
        if (!ctrl) return;
        ctrl.face.color.copy(
          computePartTintColor(
            ctrl.rawHex,
            targetHex,
            progress,
            false,
            ctrl.presetId
          )
        );
        ctrl.edge.color.copy(
          computePartTintColor(
            ctrl.rawHex,
            targetHex,
            progress,
            true,
            ctrl.presetId
          )
        );
      },
      dispose: () => {
        for (const geo of geometries) {
          geo.dispose();
        }
        for (const mat of ownedMaterials) {
          mat.dispose();
        }
      }
    };
  }
}
