import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { P1_COMMISSIONS } from '../data/commissions.ts';
import {
  buildReservedMap,
  validateCraftStart
} from './craftRules.ts';
import type {
  BlueprintDef,
  CollectionRecord,
  ColorDef,
  CommissionState,
  CraftMode,
  CraftSession,
  CraftStage,
  FinishOptionDef,
  FinishSelection,
  FinishedItem,
  MaterialDef,
  PartSelection,
  QuantityMap,
  SaveState,
  ValidationIssue
} from './types.ts';

export function createInitialCommissionsState(): Record<string, CommissionState> {
  const map: Record<string, CommissionState> = {};
  for (const com of P1_COMMISSIONS) {
    map[com.id] = { id: com.id, status: 'open' };
  }
  return map;
}

export function createInitialSaveState(
  blueprint: BlueprintDef,
  inventoryOverride?: QuantityMap
): SaveState {
  return {
    schemaVersion: 5,
    revision: 1,
    gold: P0_TEST_CONFIG.initialGold,
    reputation: P0_TEST_CONFIG.initialReputation,
    inventory: {
      ...(inventoryOverride ?? P0_TEST_CONFIG.initialInventorySufficient)
    },
    unlockedBlueprintIds: [blueprint.id],
    masteredBlueprintIds: [],
    craftSession: null,
    items: {},
    collection: {},
    commissions: createInitialCommissionsState(),
    activeCommissionId: null,
    placements: {},
    customColors: [],
    customMaterials: [],
    savedScenes: [],
    claimedExhibitionIds: [],
    workshop: {
      level: P0_TEST_CONFIG.workshop.level,
      unlockedFacilityIds: ['workbench_basic']
    },
    onboardingDismissed: false,
    settings: { ...P0_TEST_CONFIG.defaultSettings }
  };
}

export interface CommandOutcome {
  ok: boolean;
  state: SaveState;
  issues: ValidationIssue[];
  createdItem?: FinishedItem;
}

export interface CraftCatalogRefs {
  blueprintsById: Record<string, BlueprintDef>;
  materialsById: Record<string, MaterialDef>;
  colorsById: Record<string, ColorDef>;
  finishesById: Record<string, FinishOptionDef>;
}

/**
 * 제작 시작: 보유 재고를 차감하지 않고 세션에 필요 수량을 예약한다.
 */
export function startCraftSession(
  state: SaveState,
  params: {
    blueprintId: string;
    mode: CraftMode;
    selections: Record<string, PartSelection>;
    sessionId: string;
  },
  refs: CraftCatalogRefs
): CommandOutcome {
  if (state.craftSession !== null) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'SESSION_ALREADY_ACTIVE',
          message: '진행 중인 제작 세션이 이미 있습니다. 완료 또는 취소 후 새로 시작하세요.'
        }
      ]
    };
  }

  const blueprint = refs.blueprintsById[params.blueprintId];
  if (!blueprint) {
    return {
      ok: false,
      state,
      issues: [{ code: 'BLUEPRINT_LOCKED', message: '도안을 찾을 수 없습니다.' }]
    };
  }

  const validation = validateCraftStart({
    blueprint,
    mode: params.mode,
    selections: params.selections,
    inventory: state.inventory,
    unlockedBlueprintIds: state.unlockedBlueprintIds,
    masteredBlueprintIds: state.masteredBlueprintIds,
    materialsById: refs.materialsById,
    colorsById: refs.colorsById
  });

  if (!validation.ok) {
    return { ok: false, state, issues: validation.issues };
  }

  const clonedSelections: Record<string, PartSelection> = {};
  for (const part of blueprint.parts) {
    const sel = params.selections[part.id]!;
    clonedSelections[part.id] = { ...sel };
  }

  const paintProgress: Record<string, number> = {};
  for (const part of blueprint.parts) {
    if (part.paintable) {
      paintProgress[part.id] = params.mode === 'quick' ? 1 : 0;
    }
  }

  const initialStage: CraftStage = params.mode === 'quick' ? 'finish' : 'cut';
  const session: CraftSession = {
    id: params.sessionId,
    blueprintId: blueprint.id,
    mode: params.mode,
    stage: initialStage,
    selections: clonedSelections,
    finishSelections: { finishOptionId: null },
    reserved: buildReservedMap(validation.requirements),
    cutDoneIds:
      params.mode === 'quick' ? blueprint.parts.map((p) => p.id) : [],
    assembledIds:
      params.mode === 'quick' ? blueprint.parts.map((p) => p.id) : [],
    paintProgress,
    paintHistory: [],
    revision: 1
  };

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: session
    }
  };
}

/**
 * 진행 중 세션의 재료/색상 또는 마감 선택을 변경하며 재고를 재검증한다.
 */
export function updateSessionSelections(
  state: SaveState,
  patch: {
    partId?: string;
    selection?: PartSelection;
    finishSelections?: FinishSelection;
    recordPaintHistory?: boolean;
  },
  refs: CraftCatalogRefs
): CommandOutcome {
  const session = state.craftSession;
  if (!session) {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '활성 제작 세션이 없습니다.' }]
    };
  }

  const blueprint = refs.blueprintsById[session.blueprintId];
  if (!blueprint) {
    return {
      ok: false,
      state,
      issues: [{ code: 'BLUEPRINT_LOCKED', message: '도안을 찾을 수 없습니다.' }]
    };
  }

  const nextSelections = { ...session.selections };
  let nextPaintHistory = session.paintHistory;
  const nextPaintProgress = { ...session.paintProgress };

  if (patch.partId && patch.selection) {
    const prevSel = session.selections[patch.partId];
    if (patch.recordPaintHistory && prevSel) {
      nextPaintHistory = [
        ...session.paintHistory,
        {
          partId: patch.partId,
          prevColorId: prevSel.colorId,
          prevProgress: session.paintProgress[patch.partId] ?? 0
        }
      ];
    }
    nextSelections[patch.partId] = { ...patch.selection };
  }

  const nextFinish = patch.finishSelections ?? session.finishSelections;

  const validation = validateCraftStart({
    blueprint,
    mode: session.mode,
    selections: nextSelections,
    inventory: state.inventory,
    unlockedBlueprintIds: state.unlockedBlueprintIds,
    masteredBlueprintIds: state.masteredBlueprintIds,
    materialsById: refs.materialsById,
    colorsById: refs.colorsById,
    finishSelections: nextFinish,
    finishesById: refs.finishesById
  });

  if (!validation.ok) {
    return { ok: false, state, issues: validation.issues };
  }

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: {
        ...session,
        selections: nextSelections,
        finishSelections: nextFinish,
        reserved: buildReservedMap(validation.requirements),
        paintProgress: nextPaintProgress,
        paintHistory: nextPaintHistory,
        revision: session.revision + 1
      }
    }
  };
}

export function markSessionPartCut(
  state: SaveState,
  partId: string,
  blueprint: BlueprintDef
): CommandOutcome {
  const session = state.craftSession;
  if (!session || session.stage !== 'cut') {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '재단 단계가 아닙니다.' }]
    };
  }
  if (!blueprint.parts.some((p) => p.id === partId)) {
    return {
      ok: false,
      state,
      issues: [{ code: 'INVALID_MATERIAL', message: '알 수 없는 부품입니다.' }]
    };
  }
  if (session.cutDoneIds.includes(partId)) {
    return { ok: true, state, issues: [] };
  }

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: {
        ...session,
        cutDoneIds: [...session.cutDoneIds, partId],
        revision: session.revision + 1
      }
    }
  };
}

export function markSessionPartAssembled(
  state: SaveState,
  partId: string,
  blueprint: BlueprintDef
): CommandOutcome {
  const session = state.craftSession;
  if (!session || session.stage !== 'assemble') {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '조립 단계가 아닙니다.' }]
    };
  }
  const part = blueprint.parts.find((p) => p.id === partId);
  if (!part) {
    return {
      ok: false,
      state,
      issues: [{ code: 'INVALID_MATERIAL', message: '알 수 없는 부품입니다.' }]
    };
  }
  if (session.assembledIds.includes(partId)) {
    return { ok: true, state, issues: [] };
  }
  const missingPrereq = part.prerequisites.find(
    (reqId) => !session.assembledIds.includes(reqId)
  );
  if (missingPrereq) {
    const reqPart = blueprint.parts.find((p) => p.id === missingPrereq);
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'PREREQUISITE_NOT_MET',
          partId,
          message: `먼저 ${reqPart?.name ?? '이전 부품'}을(를) 조립해 주세요.`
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
      craftSession: {
        ...session,
        assembledIds: [...session.assembledIds, partId],
        revision: session.revision + 1
      }
    }
  };
}

export function applyPaintStroke(
  state: SaveState,
  partId: string,
  deltaProgress: number,
  blueprint: BlueprintDef,
  recordUndoSnapshot = false
): CommandOutcome {
  const session = state.craftSession;
  if (!session || session.stage !== 'paint') {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '채색 단계가 아닙니다.' }]
    };
  }
  const part = blueprint.parts.find((p) => p.id === partId);
  if (!part || !part.paintable || deltaProgress <= 0) {
    return { ok: false, state, issues: [] };
  }

  const prevProgress = session.paintProgress[partId] ?? 0;
  if (prevProgress >= 1) {
    return { ok: true, state, issues: [] };
  }
  const nextProgress = Math.min(
    1,
    Number((prevProgress + deltaProgress).toFixed(4))
  );
  const prevColorId = session.selections[partId]?.colorId ?? null;
  const paintHistory = recordUndoSnapshot
    ? [...session.paintHistory, { partId, prevColorId, prevProgress }]
    : session.paintHistory;

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: {
        ...session,
        paintProgress: {
          ...session.paintProgress,
          [partId]: nextProgress
        },
        paintHistory,
        revision: session.revision + 1
      }
    }
  };
}

export function undoLastPaintAction(state: SaveState): CommandOutcome {
  const session = state.craftSession;
  if (
    !session ||
    session.stage !== 'paint' ||
    session.paintHistory.length === 0
  ) {
    return { ok: false, state, issues: [] };
  }

  const last = session.paintHistory[session.paintHistory.length - 1]!;
  const prevSel = session.selections[last.partId];
  const nextSelections = prevSel
    ? {
        ...session.selections,
        [last.partId]: { ...prevSel, colorId: last.prevColorId }
      }
    : session.selections;

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: {
        ...session,
        selections: nextSelections,
        paintProgress: {
          ...session.paintProgress,
          [last.partId]: last.prevProgress
        },
        paintHistory: session.paintHistory.slice(0, -1),
        revision: session.revision + 1
      }
    }
  };
}

export function isStageCompleted(
  session: CraftSession,
  stage: CraftStage,
  blueprint: BlueprintDef
): boolean {
  if (stage === 'cut') {
    return blueprint.parts.every((p) => session.cutDoneIds.includes(p.id));
  }
  if (stage === 'assemble') {
    return blueprint.parts.every((p) => session.assembledIds.includes(p.id));
  }
  if (stage === 'paint') {
    return blueprint.parts
      .filter((p) => p.paintable)
      .every((p) => (session.paintProgress[p.id] ?? 0) >= 1);
  }
  if (stage === 'finish') {
    return true;
  }
  return false;
}

export function advanceCraftStage(
  state: SaveState,
  targetStage: CraftStage,
  blueprint: BlueprintDef
): CommandOutcome {
  const session = state.craftSession;
  if (!session) {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '활성 제작 세션이 없습니다.' }]
    };
  }

  const order: CraftStage[] = ['cut', 'assemble', 'paint', 'finish'];
  const currentIdx = order.indexOf(session.stage);
  const targetIdx = order.indexOf(targetStage);
  if (currentIdx === -1 || targetIdx === -1) {
    return {
      ok: false,
      state,
      issues: [{ code: 'STAGE_INCOMPLETE', message: '잘못된 제작 단계입니다.' }]
    };
  }

  if (targetIdx > currentIdx) {
    for (let i = currentIdx; i < targetIdx; i += 1) {
      const stageToCheck = order[i]!;
      if (!isStageCompleted(session, stageToCheck, blueprint)) {
        return {
          ok: false,
          state,
          issues: [
            {
              code: 'STAGE_INCOMPLETE',
              message: '현재 단계의 모든 작업을 완료해야 다음 단계로 이동할 수 있습니다.'
            }
          ]
        };
      }
    }
  }

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: {
        ...session,
        stage: targetStage,
        revision: session.revision + 1
      }
    }
  };
}

export function cancelCraftSession(
  state: SaveState,
  expectedSessionId: string
): CommandOutcome {
  if (!state.craftSession || state.craftSession.id !== expectedSessionId) {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '취소할 제작 세션이 일치하지 않습니다.' }]
    };
  }

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      craftSession: null
    }
  };
}

/**
 * 제작 완료: 재료 1회 차감 + 작품 1개 + 도안·재료 발견 기록 등록.
 * 직접/간편 제작 모두 동일한 판매 가치 규칙을 적용하며, 자동 G/평판 지급은 하지 않는다.
 */
export function completeCraftSession(
  state: SaveState,
  params: {
    sessionId: string;
    expectedRevision: number;
    completedAtIso: string;
  },
  refs: CraftCatalogRefs
): CommandOutcome {
  const session = state.craftSession;
  if (!session || session.id !== params.sessionId) {
    return {
      ok: false,
      state,
      issues: [{ code: 'SESSION_NOT_FOUND', message: '완료할 제작 세션이 없습니다.' }]
    };
  }

  if (session.revision !== params.expectedRevision) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'REVISION_MISMATCH',
          message: '이미 처리되었거나 오래된 요청입니다.'
        }
      ]
    };
  }

  const blueprint = refs.blueprintsById[session.blueprintId];
  if (!blueprint) {
    return {
      ok: false,
      state,
      issues: [{ code: 'BLUEPRINT_LOCKED', message: '도안을 찾을 수 없습니다.' }]
    };
  }

  if (session.mode === 'direct') {
    const requiredStages: CraftStage[] = ['cut', 'assemble', 'paint'];
    for (const st of requiredStages) {
      if (!isStageCompleted(session, st, blueprint)) {
        return {
          ok: false,
          state,
          issues: [
            {
              code: 'STAGE_INCOMPLETE',
              message: '필수 제작 단계가 아직 완료되지 않았습니다.'
            }
          ]
        };
      }
    }
  }

  const validation = validateCraftStart({
    blueprint,
    mode: session.mode,
    selections: session.selections,
    inventory: state.inventory,
    unlockedBlueprintIds: state.unlockedBlueprintIds,
    masteredBlueprintIds: state.masteredBlueprintIds,
    materialsById: refs.materialsById,
    colorsById: refs.colorsById,
    finishSelections: session.finishSelections,
    finishesById: refs.finishesById
  });

  if (!validation.ok) {
    return { ok: false, state, issues: validation.issues };
  }

  const nextInventory: QuantityMap = { ...state.inventory };
  for (const req of validation.requirements) {
    nextInventory[req.materialId] =
      (nextInventory[req.materialId] ?? 0) - req.required;
  }

  const itemId = `item_${session.id}`;
  if (state.items[itemId]) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'REVISION_MISMATCH',
          message: '동일 세션에서 이미 작품이 생성되었습니다.'
        }
      ]
    };
  }

  const clonedSelections: Record<string, PartSelection> = {};
  for (const [k, v] of Object.entries(session.selections)) {
    clonedSelections[k] = { ...v };
  }

  const finishExtraValue = session.finishSelections.finishOptionId ? 20 : 0;
  const createdItem: FinishedItem = {
    id: itemId,
    blueprintId: blueprint.id,
    mode: session.mode,
    selections: clonedSelections,
    finishSelections: { ...session.finishSelections },
    salePrice: blueprint.baseSalePrice + finishExtraValue,
    createdFromSessionId: session.id,
    location: 'storage',
    createdAt: params.completedAtIso
  };

  const nextCollection: Record<string, CollectionRecord> = {
    ...state.collection
  };
  const bpKey = `blueprint:${blueprint.id}`;
  if (!nextCollection[bpKey]) {
    nextCollection[bpKey] = {
      key: bpKey,
      kind: 'blueprint',
      definitionId: blueprint.id,
      firstDiscoveredAt: params.completedAtIso
    };
  }
  for (const req of validation.requirements) {
    const matKey = `material:${req.materialId}`;
    if (!nextCollection[matKey]) {
      nextCollection[matKey] = {
        key: matKey,
        kind: 'material',
        definitionId: req.materialId,
        firstDiscoveredAt: params.completedAtIso
      };
    }
  }

  const nextMastered =
    session.mode === 'direct' &&
    !state.masteredBlueprintIds.includes(blueprint.id)
      ? [...state.masteredBlueprintIds, blueprint.id]
      : state.masteredBlueprintIds;

  return {
    ok: true,
    issues: [],
    createdItem,
    state: {
      ...state,
      revision: state.revision + 1,
      inventory: nextInventory,
      masteredBlueprintIds: nextMastered,
      craftSession: null,
      items: {
        ...state.items,
        [itemId]: createdItem
      },
      collection: nextCollection
    }
  };
}
