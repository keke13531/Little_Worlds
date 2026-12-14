import { P0_COLORS } from '../data/colors.ts';
import { P0_MATERIALS } from '../data/materials.ts';
import { getAvailableInventory } from './craftRules.ts';
import type { CommandOutcome } from './craftTransactions.ts';
import type {
  CollectionRecord,
  ColorDef,
  MaterialDef,
  RecipeDef,
  SaveState,
  ValidationIssue
} from './types.ts';

/**
 * 기본 재료 카탈로그와 조색으로 생성된 커스텀 물감 재료를 합쳐 반환한다.
 */
export function getAllMaterials(state: SaveState): MaterialDef[] {
  return [...P0_MATERIALS, ...state.customMaterials];
}

export function getAllMaterialsById(
  state: SaveState
): Record<string, MaterialDef> {
  const map: Record<string, MaterialDef> = {};
  for (const mat of getAllMaterials(state)) {
    map[mat.id] = mat;
  }
  return map;
}

/**
 * 기본 도료 색상과 조색으로 생성된 커스텀 색상을 합쳐 반환한다.
 */
export function getAllColors(state: SaveState): ColorDef[] {
  return [...P0_COLORS, ...state.customColors];
}

export function getAllColorsById(state: SaveState): Record<string, ColorDef> {
  const map: Record<string, ColorDef> = {};
  for (const c of getAllColors(state)) {
    map[c.id] = c;
  }
  return map;
}

function parseRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const norm =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const r = Number.parseInt(norm.slice(0, 2), 16) || 0;
  const g = Number.parseInt(norm.slice(2, 4), 16) || 0;
  const b = Number.parseInt(norm.slice(4, 6), 16) || 0;
  return [r, g, b];
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

/**
 * 두 sRGB HEX 색상을 동일 비율로 혼합해 결정적인 중간 색상 HEX를 계산한다.
 */
export function blendHexColors(hexA: string, hexB: string): string {
  const [r1, g1, b1] = parseRgb(hexA);
  const [r2, g2, b2] = parseRgb(hexB);
  const r = (r1 + r2) / 2;
  const g = (g1 + g2) / 2;
  const b = (b1 + b2) / 2;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

export interface ProcessingOutcome extends CommandOutcome {
  outputMaterialId?: string;
  outputColorId?: string;
}

/**
 * 공방 Lv.3 재료 가공 레시피 실행:
 * 활성 제작 예약 재고를 침범하지 않고 입력 재료를 차감해 가공 재료를 1회 생산한다.
 */
export function executeProcessingRecipe(
  state: SaveState,
  recipeId: string,
  recipesById: Record<string, RecipeDef>,
  materialsById: Record<string, MaterialDef>,
  processedAtIso: string
): ProcessingOutcome {
  const recipe = recipesById[recipeId];
  if (!recipe) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'RECIPE_NOT_FOUND',
          message: '존재하지 않는 재료 가공 레시피입니다.'
        }
      ]
    };
  }

  if (state.workshop.level < recipe.requiredWorkshopLevel) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'WORKSHOP_LEVEL_TOO_LOW',
          required: recipe.requiredWorkshopLevel,
          available: state.workshop.level,
          message: `재료 가공은 공방 Lv.${recipe.requiredWorkshopLevel} 이상부터 이용할 수 있습니다.`
        }
      ]
    };
  }

  const available = getAvailableInventory(state.inventory, state.craftSession);
  const issues: ValidationIssue[] = [];

  for (const input of recipe.inputs) {
    const owned = available[input.materialId] ?? 0;
    if (owned < input.quantity) {
      const matName = materialsById[input.materialId]?.name ?? input.materialId;
      issues.push({
        code: 'INSUFFICIENT_MATERIAL',
        materialId: input.materialId,
        required: input.quantity,
        available: owned,
        message: `${matName} 가용 재고가 부족합니다. (필요 ${input.quantity} / 가능 ${owned})`
      });
    }
  }

  if (issues.length > 0) {
    return { ok: false, state, issues };
  }

  const nextInventory = { ...state.inventory };
  for (const input of recipe.inputs) {
    nextInventory[input.materialId] =
      (nextInventory[input.materialId] ?? 0) - input.quantity;
  }
  nextInventory[recipe.outputMaterialId] =
    (nextInventory[recipe.outputMaterialId] ?? 0) + recipe.outputQuantity;

  const nextCollection: Record<string, CollectionRecord> = {
    ...state.collection
  };
  const colKey = `material:${recipe.outputMaterialId}`;
  if (!nextCollection[colKey]) {
    nextCollection[colKey] = {
      key: colKey,
      kind: 'material',
      definitionId: recipe.outputMaterialId,
      firstDiscoveredAt: processedAtIso
    };
  }

  return {
    ok: true,
    issues: [],
    outputMaterialId: recipe.outputMaterialId,
    state: {
      ...state,
      revision: state.revision + 1,
      inventory: nextInventory,
      collection: nextCollection
    }
  };
}

/**
 * 공방 Lv.3 물감 조색 실행:
 * 서로 다른 두 보유 물감을 각 1개씩 소모하여 혼합 도료 2개를 생산·등록한다.
 */
export function mixPaintColors(
  state: SaveState,
  colorIdA: string,
  colorIdB: string,
  materialsById: Record<string, MaterialDef>,
  colorsById: Record<string, ColorDef>,
  mixedAtIso: string
): ProcessingOutcome {
  if (state.workshop.level < 3) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'WORKSHOP_LEVEL_TOO_LOW',
          required: 3,
          available: state.workshop.level,
          message: '물감 조색은 공방 Lv.3 전문 공방 해금 후 이용할 수 있습니다.'
        }
      ]
    };
  }

  const colorA = colorsById[colorIdA];
  const colorB = colorsById[colorIdB];
  if (!colorA || !colorB || colorA.id === colorB.id) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INVALID_COLOR',
          message: '서로 다른 두 가지 기본·보유 색상을 선택해 주세요.'
        }
      ]
    };
  }

  const available = getAvailableInventory(state.inventory, state.craftSession);
  const issues: ValidationIssue[] = [];
  for (const col of [colorA, colorB]) {
    const owned = available[col.materialId] ?? 0;
    if (owned < 1) {
      const matName = materialsById[col.materialId]?.name ?? col.name;
      issues.push({
        code: 'INSUFFICIENT_MATERIAL',
        materialId: col.materialId,
        required: 1,
        available: owned,
        message: `${matName} 가용 재고가 부족합니다. (필요 1 / 가능 ${owned})`
      });
    }
  }
  if (issues.length > 0) {
    return { ok: false, state, issues };
  }

  const mixedHex = blendHexColors(colorA.hex, colorB.hex);
  const existingColor = Object.values(colorsById).find(
    (c) => c.hex.toLowerCase() === mixedHex.toLowerCase()
  );

  let targetColor: ColorDef;
  let targetMaterial: MaterialDef | null = null;
  const nextCustomColors = [...state.customColors];
  const nextCustomMaterials = [...state.customMaterials];

  if (existingColor) {
    targetColor = existingColor;
  } else {
    const slug = mixedHex.slice(1).toLowerCase();
    const colorId = `col_mix_${slug}`;
    const matId = `mat_paint_mix_${slug}`;
    const mixedName = `${colorA.name}×${colorB.name}`;
    targetMaterial = {
      id: matId,
      name: `조색 물감 (${mixedName})`,
      category: 'paint',
      materialPresetId: 'paint',
      description: `${colorA.name}과 ${colorB.name}을 배합해 만든 공방 전용 수제 물감입니다.`,
      swatchHex: mixedHex,
      buyPrice: 0,
      unlockCondition: 'Lv.3 전문 공방 조색 전용'
    };
    targetColor = {
      id: colorId,
      name: mixedName,
      hex: mixedHex,
      materialId: matId
    };
    nextCustomMaterials.push(targetMaterial);
    nextCustomColors.push(targetColor);
  }

  const nextInventory = { ...state.inventory };
  nextInventory[colorA.materialId] = (nextInventory[colorA.materialId] ?? 0) - 1;
  nextInventory[colorB.materialId] = (nextInventory[colorB.materialId] ?? 0) - 1;
  nextInventory[targetColor.materialId] =
    (nextInventory[targetColor.materialId] ?? 0) + 2;

  const nextCollection: Record<string, CollectionRecord> = {
    ...state.collection
  };
  const colKey = `material:${targetColor.materialId}`;
  if (!nextCollection[colKey]) {
    nextCollection[colKey] = {
      key: colKey,
      kind: 'material',
      definitionId: targetColor.materialId,
      firstDiscoveredAt: mixedAtIso
    };
  }

  return {
    ok: true,
    issues: [],
    outputMaterialId: targetColor.materialId,
    outputColorId: targetColor.id,
    state: {
      ...state,
      revision: state.revision + 1,
      inventory: nextInventory,
      customColors: nextCustomColors,
      customMaterials: nextCustomMaterials,
      collection: nextCollection
    }
  };
}
