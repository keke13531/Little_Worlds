import { describe, expect, it } from 'vitest';
import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { BLUEPRINTS_BY_ID, P0_BLUEPRINTS } from '../data/blueprints.ts';
import { COLORS_BY_ID } from '../data/colors.ts';
import { COMMISSIONS_BY_ID } from '../data/commissions.ts';
import { FINISH_OPTIONS_BY_ID } from '../data/finishes.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import { createDefaultSelections } from '../domain/craftRules.ts';
import {
  advanceCraftStage,
  applyPaintStroke,
  completeCraftSession,
  createInitialSaveState,
  markSessionPartAssembled,
  markSessionPartCut,
  startCraftSession,
  type CraftCatalogRefs
} from '../domain/craftTransactions.ts';
import {
  acceptCommission,
  buyMaterial,
  checkCommissionMatch,
  checkSelectionMatchesCommission,
  clearActiveCommission,
  deliverCommission,
  sellFinishedItem
} from '../domain/economyTransactions.ts';
import {
  loadSaveState,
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

function craftCompletedHouse(
  initialState = createInitialSaveState(houseBlueprint),
  sessionId = 'sess_p1',
  roofColorId = 'col_sage'
) {
  const selections = createDefaultSelections(houseBlueprint);
  selections['part_roof'] = {
    ...selections['part_roof']!,
    colorId: roofColorId
  };

  let state = startCraftSession(
    initialState,
    {
      blueprintId: 'house_small',
      mode: 'direct',
      selections,
      sessionId
    },
    REFS
  ).state;

  for (const p of houseBlueprint.parts) {
    state = markSessionPartCut(state, p.id, houseBlueprint).state;
  }
  state = advanceCraftStage(state, 'assemble', houseBlueprint).state;
  for (const p of houseBlueprint.parts) {
    state = markSessionPartAssembled(state, p.id, houseBlueprint).state;
  }
  state = advanceCraftStage(state, 'paint', houseBlueprint).state;
  for (const p of houseBlueprint.parts.filter((bp) => bp.paintable)) {
    state = applyPaintStroke(state, p.id, 1, houseBlueprint, true).state;
  }
  state = advanceCraftStage(state, 'finish', houseBlueprint).state;

  const done = completeCraftSession(
    state,
    {
      sessionId,
      expectedRevision: state.craftSession!.revision,
      completedAtIso: '2026-12-14T09:00:00Z'
    },
    REFS
  );
  expect(done.ok).toBe(true);
  return { state: done.state, item: done.createdItem! };
}

describe('P1-01~P1-04 economy, collection, commissions, and v1->v2 migration', () => {
  it('buys materials once when gold is sufficient and blocks invalid or unaffordable purchases (E01, E02)', () => {
    const state = createInitialSaveState(houseBlueprint);
    const startGold = state.gold;
    const startCard = state.inventory['mat_paper_card']!;

    const bought = buyMaterial(
      state,
      {
        materialId: 'mat_paper_card',
        quantity: 3,
        purchasedAtIso: '2026-12-14T09:00:00Z'
      },
      MATERIALS_BY_ID
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.gold).toBe(startGold - 12 * 3);
    expect(bought.state.inventory['mat_paper_card']).toBe(startCard + 3);
    expect(bought.state.collection['material:mat_paper_card']).toBeDefined();

    // Insufficient gold blocked cleanly
    const tooMuch = buyMaterial(
      bought.state,
      {
        materialId: 'mat_wood_balsa',
        quantity: 100,
        purchasedAtIso: '2026-12-14T09:01:00Z'
      },
      MATERIALS_BY_ID
    );
    expect(tooMuch.ok).toBe(false);
    expect(tooMuch.state.gold).toBe(bought.state.gold);

    // Invalid quantity (0, -2, NaN) blocked
    expect(
      buyMaterial(
        bought.state,
        {
          materialId: 'mat_paper_card',
          quantity: 0,
          purchasedAtIso: '2026-12-14T09:01:00Z'
        },
        MATERIALS_BY_ID
      ).ok
    ).toBe(false);
    expect(
      buyMaterial(
        bought.state,
        {
          materialId: 'mat_paper_card',
          quantity: -2,
          purchasedAtIso: '2026-12-14T09:01:00Z'
        },
        MATERIALS_BY_ID
      ).ok
    ).toBe(false);
  });

  it('sells storage item once, keeps collection record, and blocks duplicate sale or diorama-placed sale (E05, E06, K03, K04)', () => {
    const { state: afterCraft, item } = craftCompletedHouse();
    const goldBefore = afterCraft.gold;
    expect(afterCraft.collection['blueprint:house_small']).toBeDefined();

    const sold = sellFinishedItem(afterCraft, item.id);
    expect(sold.ok).toBe(true);
    expect(sold.state.gold).toBe(goldBefore + item.salePrice);
    expect(sold.state.items[item.id]).toBeUndefined();
    // Collection record stays intact after sale (K03)
    expect(sold.state.collection['blueprint:house_small']).toBeDefined();

    // Selling same item again fails without adding gold (E06)
    const doubleSell = sellFinishedItem(sold.state, item.id);
    expect(doubleSell.ok).toBe(false);
    expect(doubleSell.state.gold).toBe(sold.state.gold);

    // Placed item in diorama cannot be sold
    const placedState = {
      ...afterCraft,
      items: {
        [item.id]: { ...item, location: 'diorama' as const }
      }
    };
    expect(sellFinishedItem(placedState, item.id).ok).toBe(false);
  });

  it('validates exact-spec commissions, delivers once, unlocks bakery at rep 15, and preserves collection (E07~E11)', () => {
    // Craft terracotta roof (does NOT match com_cottage_sage requiring col_sage)
    const { state: s1, item: wrongItem } = craftCompletedHouse(
      createInitialSaveState(houseBlueprint),
      'sess_wrong',
      'col_terracotta'
    );
    const sageCom = COMMISSIONS_BY_ID['com_cottage_sage']!;
    expect(
      checkCommissionMatch(
        wrongItem,
        sageCom,
        BLUEPRINTS_BY_ID,
        MATERIALS_BY_ID,
        COLORS_BY_ID
      ).matches
    ).toBe(false);

    const wrongDeliver = deliverCommission(
      s1,
      {
        commissionId: sageCom.id,
        itemId: wrongItem.id,
        deliveredAtIso: '2026-12-14T09:05:00Z'
      },
      {
        commissionsById: COMMISSIONS_BY_ID,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        materialsById: MATERIALS_BY_ID,
        colorsById: COLORS_BY_ID
      }
    );
    expect(wrongDeliver.ok).toBe(false);
    expect(wrongDeliver.state.items[wrongItem.id]).toBeDefined();

    // Craft matching sage roof house
    const { state: s2, item: rightItem } = craftCompletedHouse(
      s1,
      'sess_right',
      'col_sage'
    );
    const delivered = deliverCommission(
      s2,
      {
        commissionId: sageCom.id,
        itemId: rightItem.id,
        deliveredAtIso: '2026-12-14T09:10:00Z'
      },
      {
        commissionsById: COMMISSIONS_BY_ID,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        materialsById: MATERIALS_BY_ID,
        colorsById: COLORS_BY_ID
      }
    );
    expect(delivered.ok).toBe(true);
    expect(delivered.state.gold).toBe(s2.gold + sageCom.rewardGold);
    expect(delivered.state.reputation).toBe(15);
    expect(delivered.state.items[rightItem.id]).toBeUndefined();
    expect(delivered.state.unlockedBlueprintIds).toContain('bakery');
    expect(delivered.state.collection['blueprint:house_small']).toBeDefined();

    // Duplicate delivery on completed commission fails (E09)
    const dupDeliver = deliverCommission(
      delivered.state,
      {
        commissionId: sageCom.id,
        itemId: wrongItem.id,
        deliveredAtIso: '2026-12-14T09:11:00Z'
      },
      {
        commissionsById: COMMISSIONS_BY_ID,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        materialsById: MATERIALS_BY_ID,
        colorsById: COLORS_BY_ID
      }
    );
    expect(dupDeliver.ok).toBe(false);
    expect(dupDeliver.state.gold).toBe(delivered.state.gold);
  });

  it('migrates P0 schemaVersion 1 save data to v2 without losing items or mastered blueprints', () => {
    const v1Save = {
      schemaVersion: 1,
      revision: 4,
      gold: 0,
      reputation: 0,
      inventory: {
        mat_paper_card: 13,
        mat_paper_corrugated: 8,
        mat_wood_balsa: 10,
        mat_paint_cream: 8,
        mat_paint_terracotta: 9,
        mat_paint_sage: 10,
        mat_paint_dusty_blue: 9
      },
      unlockedBlueprintIds: ['house_small'],
      masteredBlueprintIds: ['house_small'],
      craftSession: null,
      items: {
        item_old: {
          id: 'item_old',
          blueprintId: 'house_small',
          mode: 'direct',
          selections: createDefaultSelections(houseBlueprint),
          finishSelections: { finishOptionId: null },
          createdFromSessionId: 'old_sess',
          location: 'storage',
          createdAt: '2026-12-14T08:00:00Z'
        }
      },
      collection: {
        'blueprint:house_small': {
          key: 'blueprint:house_small',
          kind: 'blueprint',
          definitionId: 'house_small',
          firstDiscoveredAt: '2026-12-14T08:00:00Z'
        }
      },
      workshop: { level: 1, unlockedFacilityIds: ['workbench_basic'] },
      settings: { graphicsQuality: 'high', showGuides: true }
    };

    const storage: StorageLike = {
      getItem: (k) => (k === SAVE_STORAGE_KEY ? JSON.stringify(v1Save) : null),
      setItem: () => {},
      removeItem: () => {}
    };

    const loaded = loadSaveState(storage);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.schemaVersion).toBe(5);
      expect(loaded.state.gold).toBe(P0_TEST_CONFIG.initialGold);
      expect(loaded.state.masteredBlueprintIds).toContain('house_small');
      expect(loaded.state.items['item_old']?.salePrice).toBe(290);
      expect(loaded.state.inventory['mat_paper_kraft']).toBe(
        P0_TEST_CONFIG.initialInventorySufficient.mat_paper_kraft
      );
      expect(loaded.state.commissions['com_cottage_sage']?.status).toBe('open');
    }
  });

  it('accepts, tracks live draft match, clears, and clears activeCommissionId on delivery', () => {
    let state = createInitialSaveState(houseBlueprint);
    const sageCom = COMMISSIONS_BY_ID['com_cottage_sage']!;

    // Cannot accept locked commission requiring rep 15
    expect(
      acceptCommission(state, 'com_bakery_warm', COMMISSIONS_BY_ID).ok
    ).toBe(false);

    // Accept unlocked commission
    const accepted = acceptCommission(state, sageCom.id, COMMISSIONS_BY_ID);
    expect(accepted.ok).toBe(true);
    expect(accepted.state.activeCommissionId).toBe(sageCom.id);
    state = accepted.state;

    // Live selection matching
    const draft = createDefaultSelections(houseBlueprint);
    expect(
      checkSelectionMatchesCommission(
        'house_small',
        draft,
        sageCom,
        BLUEPRINTS_BY_ID,
        MATERIALS_BY_ID,
        COLORS_BY_ID
      ).matches
    ).toBe(false);

    draft['part_roof'] = { ...draft['part_roof']!, colorId: 'col_sage' };
    expect(
      checkSelectionMatchesCommission(
        'house_small',
        draft,
        sageCom,
        BLUEPRINTS_BY_ID,
        MATERIALS_BY_ID,
        COLORS_BY_ID
      ).matches
    ).toBe(true);

    // Clear and re-accept
    const cleared = clearActiveCommission(state);
    expect(cleared.state.activeCommissionId).toBeNull();

    state = acceptCommission(cleared.state, sageCom.id, COMMISSIONS_BY_ID).state;
    const { state: sAfter, item } = craftCompletedHouse(
      state,
      'sess_active_com',
      'col_sage'
    );
    const delivered = deliverCommission(
      sAfter,
      {
        commissionId: sageCom.id,
        itemId: item.id,
        deliveredAtIso: '2026-12-14T11:00:00Z'
      },
      {
        commissionsById: COMMISSIONS_BY_ID,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        materialsById: MATERIALS_BY_ID,
        colorsById: COLORS_BY_ID
      }
    );
    expect(delivered.ok).toBe(true);
    expect(delivered.state.activeCommissionId).toBeNull();
  });
});
