import type {
  BlueprintDef,
  ColorDef,
  CraftMode,
  CraftSession,
  CraftValidationResult,
  FinishOptionDef,
  FinishSelection,
  MaterialDef,
  PartSelection,
  QuantityMap,
  RequirementSummary,
  ValidationIssue
} from './types.ts';

/**
 * 음이 아닌 안전한 정수 여부를 검사한다. (음수, 소수, NaN, Infinity 거절)
 */
export function isSafeNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    Number.isSafeInteger(value)
  );
}

/**
 * 최초 직접 제작 완료 이후에만 간편 제작을 허용한다.
 */
export function canUseQuickCraft(
  blueprintId: string,
  masteredBlueprintIds: readonly string[]
): boolean {
  return masteredBlueprintIds.includes(blueprintId);
}

/**
 * 도안의 기본 부품 선택 상태를 생성한다.
 */
export function createDefaultSelections(
  blueprint: BlueprintDef
): Record<string, PartSelection> {
  const selections: Record<string, PartSelection> = {};
  for (const part of blueprint.parts) {
    selections[part.id] = {
      materialId: part.defaultMaterialId,
      colorId: part.paintable ? part.defaultColorId : null
    };
  }
  return selections;
}

/**
 * 총 보유량에서 활성 세션 예약량을 제외한 실제 가용 재고를 반환한다.
 */
export function getAvailableInventory(
  inventory: QuantityMap,
  craftSession: CraftSession | null
): QuantityMap {
  const available: QuantityMap = {};
  const keys = new Set([
    ...Object.keys(inventory),
    ...Object.keys(craftSession?.reserved ?? {})
  ]);
  for (const key of keys) {
    const owned = isSafeNonNegativeInt(inventory[key]) ? inventory[key] : 0;
    const reserved = isSafeNonNegativeInt(craftSession?.reserved[key])
      ? craftSession!.reserved[key]!
      : 0;
    available[key] = Math.max(0, owned - reserved);
  }
  return available;
}

/**
 * 현재 부위별 재료/색상 + 선택적 마감으로부터 재료별 필요 수량과 보유/부족 수량을 합산 계산한다.
 */
export function computeRequirements(
  blueprint: BlueprintDef,
  selections: Record<string, PartSelection>,
  materialsById: Record<string, MaterialDef>,
  colorsById: Record<string, ColorDef>,
  inventory: QuantityMap,
  finishSelections?: FinishSelection,
  finishesById?: Record<string, FinishOptionDef>
): RequirementSummary[] {
  const requiredByMaterial = new Map<string, number>();

  for (const part of blueprint.parts) {
    const selection = selections[part.id];
    const materialId = selection?.materialId ?? part.defaultMaterialId;
    if (materialsById[materialId]) {
      requiredByMaterial.set(
        materialId,
        (requiredByMaterial.get(materialId) ?? 0) + part.quantity
      );
    }

    if (part.paintable) {
      const colorId = selection?.colorId ?? part.defaultColorId;
      const colorDef = colorId ? colorsById[colorId] : undefined;
      if (colorDef && materialsById[colorDef.materialId]) {
        requiredByMaterial.set(
          colorDef.materialId,
          (requiredByMaterial.get(colorDef.materialId) ?? 0) + 1
        );
      }
    }
  }

  if (finishSelections?.finishOptionId && finishesById) {
    const fin = finishesById[finishSelections.finishOptionId];
    if (fin?.requiredMaterialId && fin.requiredQuantity > 0) {
      requiredByMaterial.set(
        fin.requiredMaterialId,
        (requiredByMaterial.get(fin.requiredMaterialId) ?? 0) +
          fin.requiredQuantity
      );
    }
  }

  const summaries: RequirementSummary[] = [];
  for (const [materialId, required] of requiredByMaterial.entries()) {
    const mat = materialsById[materialId];
    if (!mat) continue;
    const rawAvailable = inventory[materialId] ?? 0;
    const available = isSafeNonNegativeInt(rawAvailable) ? rawAvailable : 0;
    const shortage = Math.max(0, required - available);

    summaries.push({
      materialId,
      materialName: mat.name,
      category: mat.category,
      required,
      available,
      shortage
    });
  }

  const categoryOrder: Record<MaterialDef['category'], number> = {
    paper: 0,
    wood: 1,
    clay: 2,
    foliage: 3,
    fabric: 4,
    paint: 5
  };
  summaries.sort((a, b) => {
    const catDiff = categoryOrder[a.category] - categoryOrder[b.category];
    if (catDiff !== 0) return catDiff;
    return a.materialName.localeCompare(b.materialName, 'ko');
  });

  return summaries;
}

export function buildReservedMap(
  requirements: readonly RequirementSummary[]
): QuantityMap {
  const map: QuantityMap = {};
  for (const req of requirements) {
    if (req.required > 0) {
      map[req.materialId] = req.required;
    }
  }
  return map;
}

export interface ValidateCraftStartParams {
  blueprint: BlueprintDef;
  mode: CraftMode;
  selections: Record<string, PartSelection>;
  inventory: QuantityMap;
  unlockedBlueprintIds: readonly string[];
  masteredBlueprintIds: readonly string[];
  materialsById: Record<string, MaterialDef>;
  colorsById: Record<string, ColorDef>;
  finishSelections?: FinishSelection;
  finishesById?: Record<string, FinishOptionDef>;
}

/**
 * 제작 시작 전 도안 해금, 제작 방식, 부위별 호환 재료/색상, 재고 무결성을 순수 함수로 검증한다.
 */
export function validateCraftStart(
  params: ValidateCraftStartParams
): CraftValidationResult {
  const {
    blueprint,
    mode,
    selections,
    inventory,
    unlockedBlueprintIds,
    masteredBlueprintIds,
    materialsById,
    colorsById,
    finishSelections,
    finishesById
  } = params;

  const issues: ValidationIssue[] = [];

  if (!unlockedBlueprintIds.includes(blueprint.id)) {
    issues.push({
      code: 'BLUEPRINT_LOCKED',
      message: `${blueprint.name} 도안이 아직 해금되지 않았습니다.`
    });
  }

  if (mode === 'quick' && !canUseQuickCraft(blueprint.id, masteredBlueprintIds)) {
    issues.push({
      code: 'QUICK_CRAFT_LOCKED',
      message: '최초 제작은 직접 제작만 가능합니다. 첫 완성 후 간편 제작이 열립니다.'
    });
  }

  for (const part of blueprint.parts) {
    const selection = selections[part.id];
    if (!selection) {
      issues.push({
        code: 'INVALID_MATERIAL',
        partId: part.id,
        message: `${part.name} 부위의 재료가 선택되지 않았습니다.`
      });
      continue;
    }

    const material = materialsById[selection.materialId];
    if (!material) {
      issues.push({
        code: 'INVALID_MATERIAL',
        partId: part.id,
        materialId: selection.materialId,
        message: `${part.name}에 존재하지 않는 재료가 지정되었습니다.`
      });
    } else if (!part.compatibleMaterialIds.includes(material.id)) {
      issues.push({
        code: 'INCOMPATIBLE_MATERIAL',
        partId: part.id,
        materialId: material.id,
        message: `${material.name}은(는) ${part.name} 부위에 사용할 수 없습니다.`
      });
    }

    if (part.paintable) {
      if (!selection.colorId || !colorsById[selection.colorId]) {
        issues.push({
          code: 'INVALID_COLOR',
          partId: part.id,
          message: `${part.name} 부위의 유효한 물감 색상을 선택해 주세요.`
        });
      }
    }
  }

  if (finishSelections?.finishOptionId) {
    const isAllowedFinish = blueprint.finishSlotIds.includes(
      finishSelections.finishOptionId
    );
    const finishDef = finishesById?.[finishSelections.finishOptionId];
    if (!isAllowedFinish || !finishDef) {
      issues.push({
        code: 'INVALID_FINISH',
        message: '이 도안에서 사용할 수 없는 마감 옵션입니다.'
      });
    }
  }

  const requirements = computeRequirements(
    blueprint,
    selections,
    materialsById,
    colorsById,
    inventory,
    finishSelections,
    finishesById
  );

  for (const req of requirements) {
    const rawQty = inventory[req.materialId] ?? 0;
    if (!isSafeNonNegativeInt(rawQty)) {
      issues.push({
        code: 'INVALID_QUANTITY',
        materialId: req.materialId,
        message: `${req.materialName} 보유 수량이 올바르지 않습니다.`
      });
      continue;
    }

    if (req.shortage > 0) {
      issues.push({
        code: 'INSUFFICIENT_MATERIAL',
        materialId: req.materialId,
        required: req.required,
        available: req.available,
        message: `${req.materialName} 부족 (필요 ${req.required} / 보유 ${req.available}, ${req.shortage}개 부족)`
      });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    requirements
  };
}
