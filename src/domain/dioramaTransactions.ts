import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { getAvailableInventory, isSafeNonNegativeInt } from './craftRules.ts';
import type { CommandOutcome } from './craftTransactions.ts';
import type {
  CollectionRecord,
  DioramaPlacement,
  FacilityUpgradeDef,
  FinishedItem,
  GridCell,
  MaterialDef,
  PlacementType,
  PropBlueprintDef,
  QuantityMap,
  SaveState
} from './types.ts';

export const DIORAMA_COLS = P0_TEST_CONFIG.diorama.gridCols;
export const DIORAMA_ROWS = P0_TEST_CONFIG.diorama.gridRows;
export const DIORAMA_CELL_SIZE = P0_TEST_CONFIG.diorama.cellSize;
export const DIORAMA_BUILDING_SPAN = P0_TEST_CONFIG.diorama.buildingFootprintSize;

export function getPlacementTypeForItem(
  item: FinishedItem,
  propsById: Record<string, PropBlueprintDef>
): PlacementType {
  const prop = propsById[item.blueprintId];
  if (prop) return prop.placementType;
  return 'grid';
}

/**
 * 그리드 셀 좌표를 디오라마 보드 로컬 월드 좌표(중심)로 변환한다.
 */
export function gridCellToWorld(
  gx: number,
  gz: number,
  span = 1
): { wx: number; wz: number } {
  const halfBoardW = (DIORAMA_COLS * DIORAMA_CELL_SIZE) / 2;
  const halfBoardD = (DIORAMA_ROWS * DIORAMA_CELL_SIZE) / 2;
  const wx = -halfBoardW + (gx + span / 2) * DIORAMA_CELL_SIZE;
  const wz = -halfBoardD + (gz + span / 2) * DIORAMA_CELL_SIZE;
  return { wx, wz };
}

/**
 * 디오라마 보드 위 월드 좌표를 가장 가까운 그리드 셀 좌표로 스냅한다.
 */
export function worldToGridCell(
  wx: number,
  wz: number,
  span = 1
): { gx: number; gz: number } {
  const halfBoardW = (DIORAMA_COLS * DIORAMA_CELL_SIZE) / 2;
  const halfBoardD = (DIORAMA_ROWS * DIORAMA_CELL_SIZE) / 2;
  const gx = Math.round((wx + halfBoardW) / DIORAMA_CELL_SIZE - span / 2);
  const gz = Math.round((wz + halfBoardD) / DIORAMA_CELL_SIZE - span / 2);
  return { gx, gz };
}

export function computeOccupiedCells(
  placementType: PlacementType,
  blueprintId: string,
  x: number,
  z: number
): GridCell[] {
  if (placementType === 'free') return [];
  const span =
    placementType === 'grid' &&
    blueprintId !== 'fence_wood' &&
    blueprintId !== 'road_stone'
      ? DIORAMA_BUILDING_SPAN
      : 1;

  const cells: GridCell[] = [];
  for (let dx = 0; dx < span; dx += 1) {
    for (let dz = 0; dz < span; dz += 1) {
      cells.push({ gx: x + dx, gz: z + dz });
    }
  }
  return cells;
}

export function getAdjacentConnectionFlags(
  placements: Record<string, DioramaPlacement>,
  target: DioramaPlacement
): { north: boolean; east: boolean; south: boolean; west: boolean } {
  if (
    target.placementType !== 'connected' &&
    target.placementType !== 'boundary'
  ) {
    return { north: false, east: false, south: false, west: false };
  }

  let north = false;
  let east = false;
  let south = false;
  let west = false;

  for (const other of Object.values(placements)) {
    if (other.id === target.id) continue;
    if (other.blueprintId !== target.blueprintId) continue;
    if (other.x === target.x && other.z === target.z - 1) north = true;
    if (other.x === target.x + 1 && other.z === target.z) east = true;
    if (other.x === target.x && other.z === target.z + 1) south = true;
    if (other.x === target.x - 1 && other.z === target.z) west = true;
  }

  return { north, east, south, west };
}

function isFreePointInsideBuilding(
  wx: number,
  wz: number,
  placements: Record<string, DioramaPlacement>,
  ignorePlacementId?: string
): boolean {
  const buildingHalf = (DIORAMA_BUILDING_SPAN * DIORAMA_CELL_SIZE) / 2 + 0.14;
  for (const p of Object.values(placements)) {
    if (p.id === ignorePlacementId) continue;
    if (p.placementType === 'grid') {
      const center = gridCellToWorld(p.x, p.z, DIORAMA_BUILDING_SPAN);
      if (
        Math.abs(wx - center.wx) < buildingHalf &&
        Math.abs(wz - center.wz) < buildingHalf
      ) {
        return true;
      }
    } else if (p.placementType === 'free') {
      if (Math.hypot(wx - p.x, wz - p.z) < 0.34) {
        return true;
      }
    }
  }
  return false;
}

export function validatePlacementCandidate(
  state: SaveState,
  candidate: {
    placementId?: string;
    blueprintId: string;
    placementType: PlacementType;
    x: number;
    z: number;
    rotationDeg: number;
  }
): { ok: boolean; occupiedCells: GridCell[]; message?: string } {
  if (candidate.placementType === 'free') {
    const maxX = (DIORAMA_COLS * DIORAMA_CELL_SIZE) / 2 - 0.25;
    const maxZ = (DIORAMA_ROWS * DIORAMA_CELL_SIZE) / 2 - 0.25;
    if (
      !Number.isFinite(candidate.x) ||
      !Number.isFinite(candidate.z) ||
      Math.abs(candidate.x) > maxX ||
      Math.abs(candidate.z) > maxZ
    ) {
      return {
        ok: false,
        occupiedCells: [],
        message: '디오라마 보드 허용 영역 밖에는 배치할 수 없습니다.'
      };
    }

    if (
      isFreePointInsideBuilding(
        candidate.x,
        candidate.z,
        state.placements,
        candidate.placementId
      )
    ) {
      return {
        ok: false,
        occupiedCells: [],
        message: '건물이나 다른 소품과 겹치지 않는 빈 곳에 배치해 주세요.'
      };
    }

    return { ok: true, occupiedCells: [] };
  }

  if (
    !isSafeNonNegativeInt(candidate.x) ||
    !isSafeNonNegativeInt(candidate.z)
  ) {
    return {
      ok: false,
      occupiedCells: [],
      message: '그리드 좌표가 올바르지 않습니다.'
    };
  }

  const cells = computeOccupiedCells(
    candidate.placementType,
    candidate.blueprintId,
    candidate.x,
    candidate.z
  );

  for (const cell of cells) {
    if (
      cell.gx < 0 ||
      cell.gz < 0 ||
      cell.gx >= DIORAMA_COLS ||
      cell.gz >= DIORAMA_ROWS
    ) {
      return {
        ok: false,
        occupiedCells: [],
        message: '디오라마 그리드 경계를 벗어나 배치할 수 없습니다.'
      };
    }
  }

  for (const existing of Object.values(state.placements)) {
    if (existing.id === candidate.placementId) continue;

    if (existing.placementType === 'free' && candidate.placementType === 'grid') {
      const center = gridCellToWorld(
        candidate.x,
        candidate.z,
        DIORAMA_BUILDING_SPAN
      );
      const buildingHalf = (DIORAMA_BUILDING_SPAN * DIORAMA_CELL_SIZE) / 2 + 0.12;
      if (
        Math.abs(existing.x - center.wx) < buildingHalf &&
        Math.abs(existing.z - center.wz) < buildingHalf
      ) {
        return {
          ok: false,
          occupiedCells: [],
          message: '이미 배치된 작은 소품과 겹칩니다. 소품을 먼저 이동하거나 회수해 주세요.'
        };
      }
      continue;
    }

    for (const c of cells) {
      if (
        existing.occupiedCells.some(
          (ex) => ex.gx === c.gx && ex.gz === c.gz
        )
      ) {
        return {
          ok: false,
          occupiedCells: [],
          message: '이미 다른 구조물이 차지한 칸입니다.'
        };
      }
    }
  }

  return { ok: true, occupiedCells: cells };
}

/**
 * 디오라마용 소품·지형 모듈 간편 제작 (재료 소비형, 복잡한 미니게임 없음)
 */
export function craftSimpleProp(
  state: SaveState,
  params: {
    propId: string;
    itemId: string;
    craftedAtIso: string;
  },
  propsById: Record<string, PropBlueprintDef>,
  materialsById: Record<string, MaterialDef>
): CommandOutcome {
  const prop = propsById[params.propId];
  if (!prop) {
    return {
      ok: false,
      state,
      issues: [{ code: 'BLUEPRINT_LOCKED', message: '소품 도안을 찾을 수 없습니다.' }]
    };
  }

  const available = getAvailableInventory(state.inventory, state.craftSession);
  for (const req of prop.requirements) {
    const avail = available[req.materialId] ?? 0;
    if (avail < req.quantity) {
      const matName = materialsById[req.materialId]?.name ?? req.materialId;
      return {
        ok: false,
        state,
        issues: [
          {
            code: 'INSUFFICIENT_MATERIAL',
            materialId: req.materialId,
            required: req.quantity,
            available: avail,
            message: `${matName} 부족 (필요 ${req.quantity} / 가용 ${avail})`
          }
        ]
      };
    }
  }

  const nextInventory: QuantityMap = { ...state.inventory };
  const nextCollection: Record<string, CollectionRecord> = {
    ...state.collection
  };

  for (const req of prop.requirements) {
    nextInventory[req.materialId] =
      (nextInventory[req.materialId] ?? 0) - req.quantity;
    const matKey = `material:${req.materialId}`;
    if (!nextCollection[matKey]) {
      nextCollection[matKey] = {
        key: matKey,
        kind: 'material',
        definitionId: req.materialId,
        firstDiscoveredAt: params.craftedAtIso
      };
    }
  }

  const propKey = `blueprint:${prop.id}`;
  if (!nextCollection[propKey]) {
    nextCollection[propKey] = {
      key: propKey,
      kind: 'blueprint',
      definitionId: prop.id,
      firstDiscoveredAt: params.craftedAtIso
    };
  }

  const createdItem: FinishedItem = {
    id: params.itemId,
    itemKind: prop.category,
    blueprintId: prop.id,
    mode: 'quick',
    selections: {},
    finishSelections: { finishOptionId: null },
    salePrice: prop.baseSalePrice,
    createdFromSessionId: params.itemId,
    location: 'storage',
    createdAt: params.craftedAtIso
  };

  return {
    ok: true,
    issues: [],
    createdItem,
    state: {
      ...state,
      revision: state.revision + 1,
      inventory: nextInventory,
      items: {
        ...state.items,
        [createdItem.id]: createdItem
      },
      collection: nextCollection
    }
  };
}

/**
 * 공방 시설 확장 (P1-05): 자금 차감 및 레벨/시설 해금. 평판은 소비하지 않는다.
 */
export function upgradeWorkshopFacility(
  state: SaveState,
  upgradeId: string,
  upgradesById: Record<string, FacilityUpgradeDef>
): CommandOutcome {
  const upgrade = upgradesById[upgradeId];
  if (!upgrade) {
    return {
      ok: false,
      state,
      issues: [{ code: 'BLUEPRINT_LOCKED', message: '시설 정보를 찾을 수 없습니다.' }]
    };
  }

  if (state.workshop.unlockedFacilityIds.includes(upgrade.id)) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'FACILITY_ALREADY_UNLOCKED',
          message: '이미 해금된 공방 시설입니다.'
        }
      ]
    };
  }

  if (
    upgrade.prerequisiteFacilityId &&
    !state.workshop.unlockedFacilityIds.includes(upgrade.prerequisiteFacilityId)
  ) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'PREREQUISITE_NOT_MET',
          message: '이전 단계 공방 확장을 먼저 완료해야 합니다.'
        }
      ]
    };
  }

  if (state.reputation < upgrade.requiredReputation) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INSUFFICIENT_REPUTATION',
          required: upgrade.requiredReputation,
          available: state.reputation,
          message: `누적 평판 ${upgrade.requiredReputation} 이상이 필요합니다. (현재 ${state.reputation})`
        }
      ]
    };
  }

  if (state.gold < upgrade.costGold) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INSUFFICIENT_GOLD',
          required: upgrade.costGold,
          available: state.gold,
          message: `자금이 부족합니다. (필요 ${upgrade.costGold} G / 보유 ${state.gold} G)`
        }
      ]
    };
  }

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      gold: state.gold - upgrade.costGold,
      workshop: {
        level: Math.max(state.workshop.level, upgrade.level),
        unlockedFacilityIds: [
          ...state.workshop.unlockedFacilityIds,
          upgrade.id
        ]
      }
    }
  };
}

/**
 * 디오라마 배치 (P1-06): 보관 상태 작품만 배치 가능하며 중복 배치를 차단한다.
 */
export function placeItemOnDiorama(
  state: SaveState,
  params: {
    itemId: string;
    placementId: string;
    x: number;
    z: number;
    rotationDeg: number;
  },
  propsById: Record<string, PropBlueprintDef>
): CommandOutcome {
  const item = state.items[params.itemId];
  if (!item) {
    return {
      ok: false,
      state,
      issues: [{ code: 'ITEM_NOT_FOUND', message: '작품을 찾을 수 없습니다.' }]
    };
  }

  if (item.location !== 'storage') {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'ITEM_NOT_IN_STORAGE',
          message: '이미 디오라마에 배치된 작품입니다. 회수 후 다시 배치하세요.'
        }
      ]
    };
  }

  const placementType = getPlacementTypeForItem(item, propsById);
  const normalizedRot =
    placementType === 'free'
      ? ((params.rotationDeg % 360) + 360) % 360
      : Math.round(((params.rotationDeg % 360) + 360) % 360 / 90) * 90 % 360;

  const check = validatePlacementCandidate(state, {
    blueprintId: item.blueprintId,
    placementType,
    x: params.x,
    z: params.z,
    rotationDeg: normalizedRot
  });

  if (!check.ok) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'PLACEMENT_COLLISION',
          message: check.message ?? '이 위치에 배치할 수 없습니다.'
        }
      ]
    };
  }

  const placement: DioramaPlacement = {
    id: params.placementId,
    itemId: item.id,
    blueprintId: item.blueprintId,
    placementType,
    x: params.x,
    z: params.z,
    rotationDeg: normalizedRot,
    occupiedCells: check.occupiedCells
  };

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      items: {
        ...state.items,
        [item.id]: { ...item, location: 'diorama' }
      },
      placements: {
        ...state.placements,
        [placement.id]: placement
      }
    }
  };
}

export function moveOrRotateDioramaPlacement(
  state: SaveState,
  params: {
    placementId: string;
    x?: number;
    z?: number;
    rotationDeg?: number;
  }
): CommandOutcome {
  const existing = state.placements[params.placementId];
  if (!existing) {
    return {
      ok: false,
      state,
      issues: [
        { code: 'PLACEMENT_NOT_FOUND', message: '배치 항목을 찾을 수 없습니다.' }
      ]
    };
  }

  const nextX = params.x ?? existing.x;
  const nextZ = params.z ?? existing.z;
  const rawRot = params.rotationDeg ?? existing.rotationDeg;
  const nextRot =
    existing.placementType === 'free'
      ? ((rawRot % 360) + 360) % 360
      : (Math.round((((rawRot % 360) + 360) % 360) / 90) * 90) % 360;

  const check = validatePlacementCandidate(state, {
    placementId: existing.id,
    blueprintId: existing.blueprintId,
    placementType: existing.placementType,
    x: nextX,
    z: nextZ,
    rotationDeg: nextRot
  });

  if (!check.ok) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'PLACEMENT_COLLISION',
          message: check.message ?? '이동 또는 회전할 수 없는 위치입니다.'
        }
      ]
    };
  }

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      placements: {
        ...state.placements,
        [existing.id]: {
          ...existing,
          x: nextX,
          z: nextZ,
          rotationDeg: nextRot,
          occupiedCells: check.occupiedCells
        }
      }
    }
  };
}

/**
 * 디오라마 회수: 작품을 손실 없이 보관함으로 되돌린다.
 */
export function retrieveDioramaPlacement(
  state: SaveState,
  placementId: string
): CommandOutcome {
  const existing = state.placements[placementId];
  if (!existing) {
    return {
      ok: false,
      state,
      issues: [
        { code: 'PLACEMENT_NOT_FOUND', message: '회수할 배치 항목이 없습니다.' }
      ]
    };
  }

  const nextPlacements = { ...state.placements };
  delete nextPlacements[placementId];

  const item = state.items[existing.itemId];
  const nextItems = item
    ? {
        ...state.items,
        [item.id]: { ...item, location: 'storage' as const }
      }
    : state.items;

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      items: nextItems,
      placements: nextPlacements
    }
  };
}
