import { describe, expect, it } from 'vitest';
import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { BLUEPRINTS_BY_ID } from '../data/blueprints.ts';
import { COLORS_BY_ID } from '../data/colors.ts';
import { FINISH_OPTIONS_BY_ID } from '../data/finishes.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import {
  createDefaultSelections,
  getAvailableInventory
} from '../domain/craftRules.ts';
import {
  advanceCraftStage,
  applyPaintStroke,
  cancelCraftSession,
  completeCraftSession,
  createInitialSaveState,
  markSessionPartAssembled,
  markSessionPartCut,
  startCraftSession,
  undoLastPaintAction,
  updateSessionSelections,
  type CraftCatalogRefs
} from '../domain/craftTransactions.ts';
import {
  loadSaveState,
  persistSaveState,
  SAVE_STORAGE_KEY,
  type StorageLike
} from '../persistence/storageAdapter.ts';

const houseBlueprint = BLUEPRINTS_BY_ID['house_small']!;

const REFS: CraftCatalogRefs = {
  blueprintsById: BLUEPRINTS_BY_ID,
  materialsById: MATERIALS_BY_ID,
  colorsById: COLORS_BY_ID,
  finishesById: FINISH_OPTIONS_BY_ID
};

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    }
  };
}

function runDirectStagesToFinish(sessionId: string) {
  let state = createInitialSaveState(houseBlueprint);
  const start = startCraftSession(
    state,
    {
      blueprintId: 'house_small',
      mode: 'direct',
      selections: createDefaultSelections(houseBlueprint),
      sessionId
    },
    REFS
  );
  expect(start.ok).toBe(true);
  state = start.state;

  // Cannot advance to assemble before cutting all parts
  expect(advanceCraftStage(state, 'assemble', houseBlueprint).ok).toBe(false);

  for (const part of houseBlueprint.parts) {
    state = markSessionPartCut(state, part.id, houseBlueprint).state;
  }
  state = advanceCraftStage(state, 'assemble', houseBlueprint).state;

  // Prerequisite check: walls cannot assemble before base (C08 / prereq)
  expect(
    markSessionPartAssembled(state, 'part_walls', houseBlueprint).ok
  ).toBe(false);

  for (const part of houseBlueprint.parts) {
    state = markSessionPartAssembled(state, part.id, houseBlueprint).state;
  }
  state = advanceCraftStage(state, 'paint', houseBlueprint).state;

  for (const part of houseBlueprint.parts.filter((p) => p.paintable)) {
    state = applyPaintStroke(state, part.id, 1, houseBlueprint, true).state;
  }
  return advanceCraftStage(state, 'finish', houseBlueprint).state;
}

describe('P0-05~09 craftTransactions and persistence', () => {
  it('reserves materials on start, releases cleanly on cancel, and prevents duplicate completion (D01~D04, C19)', () => {
    let state = createInitialSaveState(houseBlueprint);
    const initialCard = state.inventory['mat_paper_card']!;

    const started = startCraftSession(
      state,
      {
        blueprintId: 'house_small',
        mode: 'direct',
        selections: createDefaultSelections(houseBlueprint),
        sessionId: 'sess_1'
      },
      REFS
    );
    expect(started.ok).toBe(true);
    state = started.state;

    // Total inventory stays unchanged while available reflects reservation
    expect(state.inventory['mat_paper_card']).toBe(initialCard);
    expect(
      getAvailableInventory(state.inventory, state.craftSession)['mat_paper_card']
    ).toBe(initialCard - 5);

    // Cancel restores full available inventory and creates 0 items
    const cancelled = cancelCraftSession(state, 'sess_1');
    expect(cancelled.ok).toBe(true);
    expect(cancelled.state.craftSession).toBeNull();
    expect(cancelled.state.inventory['mat_paper_card']).toBe(initialCard);
    expect(Object.keys(cancelled.state.items)).toHaveLength(0);

    // Complete full direct flow without finish (C13)
    state = runDirectStagesToFinish('sess_2');
    const goldBeforeComplete = state.gold;
    const repBeforeComplete = state.reputation;
    const sessionRev = state.craftSession!.revision;
    const completed = completeCraftSession(
      state,
      {
        sessionId: 'sess_2',
        expectedRevision: sessionRev,
        completedAtIso: '2026-12-14T08:00:00Z'
      },
      REFS
    );
    expect(completed.ok).toBe(true);
    expect(completed.createdItem).toBeDefined();
    expect(completed.state.inventory['mat_paper_card']).toBe(initialCard - 5);
    expect(Object.keys(completed.state.items)).toHaveLength(1);
    expect(completed.state.collection['blueprint:house_small']).toBeDefined();
    expect(
      Object.values(completed.state.collection).filter(
        (r) => r.kind === 'blueprint'
      )
    ).toHaveLength(1);
    expect(completed.state.masteredBlueprintIds).toContain('house_small');
    // No automatic Gold / Reputation granted on craft completion (C19)
    expect(completed.state.gold).toBe(goldBeforeComplete);
    expect(completed.state.reputation).toBe(repBeforeComplete);

    // Double click / stale event with same session & revision must fail (D04)
    const duplicate = completeCraftSession(
      completed.state,
      {
        sessionId: 'sess_2',
        expectedRevision: sessionRev,
        completedAtIso: '2026-12-14T08:00:01Z'
      },
      REFS
    );
    expect(duplicate.ok).toBe(false);
    expect(Object.keys(duplicate.state.items)).toHaveLength(1);
  });

  it('supports paint undo and rejects color or finish changes lacking stock (C11, D06)', () => {
    let state = createInitialSaveState(houseBlueprint, {
      ...P0_TEST_CONFIG.initialInventorySufficient,
      mat_paint_sage: 0,
      mat_wood_balsa: 4 // exact for base(1) + trim(3), so finish window box(+1) should fail
    });

    state = startCraftSession(
      state,
      {
        blueprintId: 'house_small',
        mode: 'direct',
        selections: createDefaultSelections(houseBlueprint),
        sessionId: 'sess_paint'
      },
      REFS
    ).state;

    for (const part of houseBlueprint.parts) {
      state = markSessionPartCut(state, part.id, houseBlueprint).state;
    }
    state = advanceCraftStage(state, 'assemble', houseBlueprint).state;
    for (const part of houseBlueprint.parts) {
      state = markSessionPartAssembled(state, part.id, houseBlueprint).state;
    }
    state = advanceCraftStage(state, 'paint', houseBlueprint).state;

    // Color change lacking stock is rejected without corrupting selection (D06)
    const badColor = updateSessionSelections(
      state,
      {
        partId: 'part_walls',
        selection: { materialId: 'mat_paper_card', colorId: 'col_sage' },
        recordPaintHistory: true
      },
      REFS
    );
    expect(badColor.ok).toBe(false);
    expect(state.craftSession?.selections['part_walls']?.colorId).toBe(
      'col_cream'
    );

    // Paint stroke + Undo restores previous progress (C11)
    const stroked = applyPaintStroke(
      state,
      'part_walls',
      0.5,
      houseBlueprint,
      true
    );
    expect(stroked.state.craftSession?.paintProgress['part_walls']).toBe(0.5);
    const undone = undoLastPaintAction(stroked.state);
    expect(undone.ok).toBe(true);
    expect(undone.state.craftSession?.paintProgress['part_walls']).toBe(0);

    // Finish option requiring extra balsa fails when balsa stock is exact (D06)
    const badFinish = updateSessionSelections(
      state,
      { finishSelections: { finishOptionId: 'fin_window_box' } },
      REFS
    );
    expect(badFinish.ok).toBe(false);
  });

  it('produces identical material consumption and appearance snapshot for direct and quick craft (C16, C17)', () => {
    const afterDirectState = completeCraftSession(
      runDirectStagesToFinish('sess_d'),
      {
        sessionId: 'sess_d',
        expectedRevision:
          runDirectStagesToFinish('sess_d').craftSession!.revision,
        completedAtIso: '2026-12-14T08:00:00Z'
      },
      REFS
    ).state;

    const invBeforeQuick = { ...afterDirectState.inventory };
    const quickStart = startCraftSession(
      afterDirectState,
      {
        blueprintId: 'house_small',
        mode: 'quick',
        selections: createDefaultSelections(houseBlueprint),
        sessionId: 'sess_q'
      },
      REFS
    );
    expect(quickStart.ok).toBe(true);
    expect(quickStart.state.craftSession?.stage).toBe('finish');

    const quickDone = completeCraftSession(
      quickStart.state,
      {
        sessionId: 'sess_q',
        expectedRevision: quickStart.state.craftSession!.revision,
        completedAtIso: '2026-12-14T08:05:00Z'
      },
      REFS
    );
    expect(quickDone.ok).toBe(true);

    const directItem = quickDone.state.items['item_sess_d']!;
    const quickItem = quickDone.state.items['item_sess_q']!;
    expect(directItem.id).not.toBe(quickItem.id);
    expect(quickItem.selections).toEqual(directItem.selections);
    expect(quickItem.finishSelections).toEqual(directItem.finishSelections);

    // Identical material cost: 5 card, 2 corrugated, 4 balsa, 2 cream, 1 terracotta, 1 dusty blue
    expect(
      invBeforeQuick['mat_paper_card']! -
        quickDone.state.inventory['mat_paper_card']!
    ).toBe(5);
    expect(
      invBeforeQuick['mat_wood_balsa']! -
        quickDone.state.inventory['mat_wood_balsa']!
    ).toBe(4);
  });

  it('protects against corrupted saves, storage errors, and stale tab writes (D09~D12)', () => {
    const storage = createMemoryStorage();
    const state1 = createInitialSaveState(houseBlueprint);
    expect(persistSaveState(storage, state1, 0).ok).toBe(true);

    const state2 = { ...state1, revision: 2 };
    expect(persistSaveState(storage, state2, 1).ok).toBe(true);

    // Stale tab with old previousKnownRevision (1) cannot overwrite revision 2 (D11)
    const staleWrite = persistSaveState(
      storage,
      { ...state1, revision: 2 },
      0
    );
    expect(staleWrite.ok).toBe(false);
    if (!staleWrite.ok) {
      expect(staleWrite.reason).toBe('stale_tab');
    }

    // Corrupted JSON is detected and never silently wiped (D10)
    storage.setItem(SAVE_STORAGE_KEY, '{broken_json');
    const corrupted = loadSaveState(storage);
    expect(corrupted.status).toBe('corrupted');
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe('{broken_json');

    // Unsupported schema version returns corrupted (D12)
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ ...state2, schemaVersion: 999 })
    );
    expect(loadSaveState(storage).status).toBe('corrupted');

    // Storage quota failure returns error without faking ok (D09)
    const failingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {}
    };
    const failWrite = persistSaveState(failingStorage, state1, 0);
    expect(failWrite.ok).toBe(false);
  });
});
