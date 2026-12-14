import { isSafeNonNegativeInt } from './craftRules.ts';
import type { CommandOutcome } from './craftTransactions.ts';
import type {
  BlueprintDef,
  CollectionRecord,
  ColorDef,
  CommissionDef,
  FinishedItem,
  MaterialDef,
  PartSelection,
  SaveState
} from './types.ts';

export interface CommissionMatchCheck {
  label: string;
  ok: boolean;
}

export interface CommissionMatchResult {
  matches: boolean;
  checks: CommissionMatchCheck[];
}

export function syncUnlockedBlueprints(
  unlockedIds: readonly string[],
  reputation: number,
  blueprints: readonly BlueprintDef[]
): string[] {
  const next = new Set(unlockedIds);
  for (const bp of blueprints) {
    if (reputation >= bp.requiredReputation) {
      next.add(bp.id);
    }
  }
  return Array.from(next);
}

export function buyMaterial(
  state: SaveState,
  params: {
    materialId: string;
    quantity: number;
    purchasedAtIso: string;
  },
  materialsById: Record<string, MaterialDef>
): CommandOutcome {
  if (!isSafeNonNegativeInt(params.quantity) || params.quantity <= 0) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INVALID_QUANTITY',
          message: '구매 수량은 1 이상의 정수여야 합니다.'
        }
      ]
    };
  }

  const mat = materialsById[params.materialId];
  if (!mat) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INVALID_MATERIAL',
          message: '존재하지 않는 재료입니다.'
        }
      ]
    };
  }

  const totalCost = mat.buyPrice * params.quantity;
  if (!isSafeNonNegativeInt(totalCost) || state.gold < totalCost) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INSUFFICIENT_GOLD',
          required: totalCost,
          available: state.gold,
          message: `자금이 부족합니다. (필요 ${totalCost} G / 보유 ${state.gold} G)`
        }
      ]
    };
  }

  const curQty = state.inventory[mat.id] ?? 0;
  const matKey = `material:${mat.id}`;
  const nextCollection: Record<string, CollectionRecord> = state.collection[matKey]
    ? state.collection
    : {
        ...state.collection,
        [matKey]: {
          key: matKey,
          kind: 'material',
          definitionId: mat.id,
          firstDiscoveredAt: params.purchasedAtIso
        }
      };

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      gold: state.gold - totalCost,
      inventory: {
        ...state.inventory,
        [mat.id]: curQty + params.quantity
      },
      collection: nextCollection
    }
  };
}

export function sellFinishedItem(
  state: SaveState,
  itemId: string
): CommandOutcome {
  const item = state.items[itemId];
  if (!item) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'ITEM_NOT_FOUND',
          message: '판매할 작품을 찾을 수 없습니다. 이미 판매되었을 수 있습니다.'
        }
      ]
    };
  }

  if (item.location !== 'storage') {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'ITEM_NOT_IN_STORAGE',
          message: '디오라마에 배치된 작품은 회수한 뒤 판매할 수 있습니다.'
        }
      ]
    };
  }

  const nextItems = { ...state.items };
  delete nextItems[itemId];

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      gold: state.gold + item.salePrice,
      items: nextItems
    }
  };
}

function evaluateSelectionsAgainstCommission(
  blueprintId: string,
  selections: Record<string, PartSelection>,
  commission: CommissionDef,
  blueprintsById: Record<string, BlueprintDef>,
  materialsById: Record<string, MaterialDef>,
  colorsById: Record<string, ColorDef>,
  extraChecks: CommissionMatchCheck[] = []
): CommissionMatchResult {
  const checks: CommissionMatchCheck[] = [];
  const targetBp = blueprintsById[commission.blueprintId];

  const bpOk = blueprintId === commission.blueprintId;
  checks.push({
    label: `도안: ${targetBp?.name ?? commission.blueprintId}`,
    ok: bpOk
  });

  for (const extra of extraChecks) {
    checks.push(extra);
  }

  for (const req of commission.partRequirements) {
    const partDef = targetBp?.parts.find((p) => p.id === req.partId);
    const sel = selections[req.partId];

    if (req.materialId) {
      const matName = materialsById[req.materialId]?.name ?? req.materialId;
      checks.push({
        label: `${partDef?.name ?? req.partId} 재료: ${matName}`,
        ok: bpOk && sel?.materialId === req.materialId
      });
    }

    if (req.colorId) {
      const colName = colorsById[req.colorId]?.name ?? req.colorId;
      checks.push({
        label: `${partDef?.name ?? req.partId} 색상: ${colName}`,
        ok: bpOk && sel?.colorId === req.colorId
      });
    }
  }

  return {
    matches: checks.every((c) => c.ok),
    checks
  };
}

/**
 * 제작 중(초안 또는 활성 세션) 선택이 수주한 의뢰 사양에 부합하는지 실시간 판정한다.
 */
export function checkSelectionMatchesCommission(
  blueprintId: string,
  selections: Record<string, PartSelection>,
  commission: CommissionDef,
  blueprintsById: Record<string, BlueprintDef>,
  materialsById: Record<string, MaterialDef>,
  colorsById: Record<string, ColorDef>
): CommissionMatchResult {
  return evaluateSelectionsAgainstCommission(
    blueprintId,
    selections,
    commission,
    blueprintsById,
    materialsById,
    colorsById
  );
}

/**
 * 완성품이 사양형 의뢰의 객관적 조건과 보관 상태를 충족하는지 판정한다.
 */
export function checkCommissionMatch(
  item: FinishedItem,
  commission: CommissionDef,
  blueprintsById: Record<string, BlueprintDef>,
  materialsById: Record<string, MaterialDef>,
  colorsById: Record<string, ColorDef>
): CommissionMatchResult {
  const extra: CommissionMatchCheck[] =
    item.location !== 'storage'
      ? [{ label: '보관함 상태 (배치 해제 필요)', ok: false }]
      : [];

  return evaluateSelectionsAgainstCommission(
    item.blueprintId,
    item.selections,
    commission,
    blueprintsById,
    materialsById,
    colorsById,
    extra
  );
}

/**
 * 의뢰 수주 (진행 목표로 띄우기): 기한·비용·페널티 없이 1건을 활성 목표로 설정한다.
 */
export function acceptCommission(
  state: SaveState,
  commissionId: string,
  commissionsById: Record<string, CommissionDef>
): CommandOutcome {
  const commission = commissionsById[commissionId];
  if (!commission) {
    return {
      ok: false,
      state,
      issues: [{ code: 'COMMISSION_NOT_FOUND', message: '의뢰를 찾을 수 없습니다.' }]
    };
  }

  if (state.commissions[commission.id]?.status === 'completed') {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'COMMISSION_ALREADY_COMPLETED',
          message: '이미 완료한 의뢰는 다시 수주할 수 없습니다.'
        }
      ]
    };
  }

  if (state.reputation < commission.requiredReputation) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'INSUFFICIENT_REPUTATION',
          required: commission.requiredReputation,
          available: state.reputation,
          message: `평판 ${commission.requiredReputation} 이상 달성 시 수주할 수 있습니다.`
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
      activeCommissionId: commission.id
    }
  };
}

export function clearActiveCommission(state: SaveState): CommandOutcome {
  if (state.activeCommissionId === null) {
    return { ok: true, state, issues: [] };
  }
  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      activeCommissionId: null
    }
  };
}

export function deliverCommission(
  state: SaveState,
  params: {
    commissionId: string;
    itemId: string;
    deliveredAtIso: string;
  },
  refs: {
    commissionsById: Record<string, CommissionDef>;
    blueprints: readonly BlueprintDef[];
    blueprintsById: Record<string, BlueprintDef>;
    materialsById: Record<string, MaterialDef>;
    colorsById: Record<string, ColorDef>;
  }
): CommandOutcome {
  const commission = refs.commissionsById[params.commissionId];
  if (!commission) {
    return {
      ok: false,
      state,
      issues: [
        { code: 'COMMISSION_NOT_FOUND', message: '의뢰를 찾을 수 없습니다.' }
      ]
    };
  }

  const curStatus = state.commissions[commission.id]?.status ?? 'open';
  if (curStatus === 'completed') {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'COMMISSION_ALREADY_COMPLETED',
          message: '이미 납품을 완료한 의뢰입니다.'
        }
      ]
    };
  }

  if (state.reputation < commission.requiredReputation) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'COMMISSION_NOT_FOUND',
          message: `평판 ${commission.requiredReputation} 달성 후 진행할 수 있습니다.`
        }
      ]
    };
  }

  const item = state.items[params.itemId];
  if (!item) {
    return {
      ok: false,
      state,
      issues: [
        { code: 'ITEM_NOT_FOUND', message: '납품할 작품을 찾을 수 없습니다.' }
      ]
    };
  }

  if (item.location !== 'storage') {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'ITEM_NOT_IN_STORAGE',
          message: '배치된 작품은 회수한 뒤 납품해야 합니다.'
        }
      ]
    };
  }

  const match = checkCommissionMatch(
    item,
    commission,
    refs.blueprintsById,
    refs.materialsById,
    refs.colorsById
  );
  if (!match.matches) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'COMMISSION_MISMATCH',
          message: '의뢰의 도안·재료·색상 조건과 일치하지 않는 작품입니다.'
        }
      ]
    };
  }

  const nextItems = { ...state.items };
  delete nextItems[params.itemId];

  const nextReputation = state.reputation + commission.rewardReputation;
  const nextUnlocked = syncUnlockedBlueprints(
    state.unlockedBlueprintIds,
    nextReputation,
    refs.blueprints
  );

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      gold: state.gold + commission.rewardGold,
      reputation: nextReputation,
      unlockedBlueprintIds: nextUnlocked,
      activeCommissionId:
        state.activeCommissionId === commission.id
          ? null
          : state.activeCommissionId,
      items: nextItems,
      commissions: {
        ...state.commissions,
        [commission.id]: {
          id: commission.id,
          status: 'completed',
          completedAt: params.deliveredAtIso
        }
      }
    }
  };
}
