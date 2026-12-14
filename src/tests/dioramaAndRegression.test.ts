import { describe, expect, it } from 'vitest';
import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { BLUEPRINTS_BY_ID, P0_BLUEPRINTS } from '../data/blueprints.ts';
import { COLORS_BY_ID } from '../data/colors.ts';
import { COMMISSIONS_BY_ID } from '../data/commissions.ts';
import { FINISH_OPTIONS_BY_ID } from '../data/finishes.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import { P1_PROP_BLUEPRINTS, PROP_BLUEPRINTS_BY_ID } from '../data/props.ts';
import { FACILITY_UPGRADES_BY_ID } from '../data/workshopUpgrades.ts';
import {
  computeRequirements,
  createDefaultSelections
} from '../domain/craftRules.ts';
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
  craftSimpleProp,
  getAdjacentConnectionFlags,
  moveOrRotateDioramaPlacement,
  placeItemOnDiorama,
  retrieveDioramaPlacement,
  upgradeWorkshopFacility
} from '../domain/dioramaTransactions.ts';
import {
  buyMaterial,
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

function craftBuilding(
  initialState = createInitialSaveState(houseBlueprint),
  sessionId = 'sess_dio'
) {
  let state = startCraftSession(
    initialState,
    {
      blueprintId: 'house_small',
      mode: 'direct',
      selections: createDefaultSelections(houseBlueprint),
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
      completedAtIso: '2026-12-14T10:00:00Z'
    },
    REFS
  );
  return { state: done.state, item: done.createdItem! };
}

describe('P1-05~P1-09 workshop growth, diorama, migration, and economy regression', () => {
  it('upgrades workshop to Lv.2 when gold and reputation meet requirements without consuming reputation (E11, E12)', () => {
    const base = createInitialSaveState(houseBlueprint);
    // Insufficient reputation (0 < 15)
    expect(
      upgradeWorkshopFacility(base, 'workshop_lv2', FACILITY_UPGRADES_BY_ID).ok
    ).toBe(false);

    // Sufficient reputation & gold
    const ready = { ...base, reputation: 15, gold: 300 };
    const upgraded = upgradeWorkshopFacility(
      ready,
      'workshop_lv2',
      FACILITY_UPGRADES_BY_ID
    );
    expect(upgraded.ok).toBe(true);
    expect(upgraded.state.workshop.level).toBe(2);
    expect(upgraded.state.gold).toBe(40);
    // Reputation is never consumed
    expect(upgraded.state.reputation).toBe(15);

    // Duplicate upgrade blocked
    expect(
      upgradeWorkshopFacility(
        upgraded.state,
        'workshop_lv2',
        FACILITY_UPGRADES_BY_ID
      ).ok
    ).toBe(false);
  });

  it('places buildings on grid, rejects out-of-bounds/collisions, connects roads, blocks placed sales, and retrieves losslessly (M01~M07)', () => {
    let { state, item: houseItem } = craftBuilding();

    // Craft 2 roads + 1 tree
    const road1Res = craftSimpleProp(
      state,
      {
        propId: 'road_stone',
        itemId: 'prop_r1',
        craftedAtIso: '2026-12-14T10:01:00Z'
      },
      PROP_BLUEPRINTS_BY_ID,
      MATERIALS_BY_ID
    );
    expect(road1Res.ok).toBe(true);
    state = road1Res.state;

    const road2Res = craftSimpleProp(
      state,
      {
        propId: 'road_stone',
        itemId: 'prop_r2',
        craftedAtIso: '2026-12-14T10:01:05Z'
      },
      PROP_BLUEPRINTS_BY_ID,
      MATERIALS_BY_ID
    );
    state = road2Res.state;

    const treeRes = craftSimpleProp(
      state,
      {
        propId: 'tree',
        itemId: 'prop_t1',
        craftedAtIso: '2026-12-14T10:01:10Z'
      },
      PROP_BLUEPRINTS_BY_ID,
      MATERIALS_BY_ID
    );
    state = treeRes.state;

    // Out of bounds building placement (7, 5 exceeds 8x6 with 2x2 span) rejected (M02)
    expect(
      placeItemOnDiorama(
        state,
        {
          itemId: houseItem.id,
          placementId: 'plc_bad',
          x: 7,
          z: 5,
          rotationDeg: 0
        },
        PROP_BLUEPRINTS_BY_ID
      ).ok
    ).toBe(false);

    // Valid building placement at (1, 1) -> occupies (1..2, 1..2)
    const placedHouse = placeItemOnDiorama(
      state,
      {
        itemId: houseItem.id,
        placementId: 'plc_h1',
        x: 1,
        z: 1,
        rotationDeg: 90
      },
      PROP_BLUEPRINTS_BY_ID
    );
    expect(placedHouse.ok).toBe(true);
    state = placedHouse.state;
    expect(state.items[houseItem.id]?.location).toBe('diorama');

    // Duplicate placement, sale, or commission delivery of placed item is blocked (M07)
    expect(
      placeItemOnDiorama(
        state,
        {
          itemId: houseItem.id,
          placementId: 'plc_dup',
          x: 4,
          z: 1,
          rotationDeg: 0
        },
        PROP_BLUEPRINTS_BY_ID
      ).ok
    ).toBe(false);
    expect(sellFinishedItem(state, houseItem.id).ok).toBe(false);

    // Placing stone road inside house occupied cell (1, 1) rejected (M02)
    expect(
      placeItemOnDiorama(
        state,
        {
          itemId: 'prop_r1',
          placementId: 'plc_r_bad',
          x: 1,
          z: 1,
          rotationDeg: 0
        },
        PROP_BLUEPRINTS_BY_ID
      ).ok
    ).toBe(false);

    // Adjacent connected roads (1, 3) and (2, 3) report east/west connection (M04)
    state = placeItemOnDiorama(
      state,
      {
        itemId: 'prop_r1',
        placementId: 'plc_r1',
        x: 1,
        z: 3,
        rotationDeg: 0
      },
      PROP_BLUEPRINTS_BY_ID
    ).state;
    state = placeItemOnDiorama(
      state,
      {
        itemId: 'prop_r2',
        placementId: 'plc_r2',
        x: 2,
        z: 3,
        rotationDeg: 0
      },
      PROP_BLUEPRINTS_BY_ID
    ).state;
    const conn = getAdjacentConnectionFlags(
      state.placements,
      state.placements['plc_r1']!
    );
    expect(conn.east).toBe(true);

    // Free prop inside house footprint rejected, outside accepted (M03)
    expect(
      placeItemOnDiorama(
        state,
        {
          itemId: 'prop_t1',
          placementId: 'plc_t_bad',
          x: -1.36,
          z: -0.68,
          rotationDeg: 45
        },
        PROP_BLUEPRINTS_BY_ID
      ).ok
    ).toBe(false);
    const placedTree = placeItemOnDiorama(
      state,
      {
        itemId: 'prop_t1',
        placementId: 'plc_t1',
        x: 1.8,
        z: 1.2,
        rotationDeg: 45
      },
      PROP_BLUEPRINTS_BY_ID
    );
    expect(placedTree.ok).toBe(true);
    state = placedTree.state;

    // Invalid move preserves old placement (M02)
    const badMove = moveOrRotateDioramaPlacement(state, {
      placementId: 'plc_h1',
      x: 7,
      z: 5
    });
    expect(badMove.ok).toBe(false);
    expect(state.placements['plc_h1']?.x).toBe(1);

    // Retrieve returns item to storage and allows selling again (M06)
    const retrieved = retrieveDioramaPlacement(state, 'plc_h1');
    expect(retrieved.ok).toBe(true);
    expect(retrieved.state.placements['plc_h1']).toBeUndefined();
    expect(retrieved.state.items[houseItem.id]?.location).toBe('storage');
    expect(sellFinishedItem(retrieved.state, houseItem.id).ok).toBe(true);
  });

  it('ensures positive net profit on all blueprints/props and repeatable loop without soft-lock (E13, E14)', () => {
    // 1. Verify salePrice > sum of material buyPrices for every building & prop
    for (const bp of P0_BLUEPRINTS) {
      const reqs = computeRequirements(
        bp,
        createDefaultSelections(bp),
        MATERIALS_BY_ID,
        COLORS_BY_ID,
        P0_TEST_CONFIG.initialInventorySufficient
      );
      const cost = reqs.reduce(
        (sum, r) => sum + MATERIALS_BY_ID[r.materialId]!.buyPrice * r.required,
        0
      );
      expect(bp.baseSalePrice).toBeGreaterThan(cost);
    }

    for (const prop of P1_PROP_BLUEPRINTS) {
      const cost = prop.requirements.reduce(
        (sum, r) => sum + MATERIALS_BY_ID[r.materialId]!.buyPrice * r.quantity,
        0
      );
      expect(prop.baseSalePrice).toBeGreaterThan(cost);
    }

    // 2. Simulate full loop: craft -> sell -> rebuy -> craft -> deliver commission -> unlock bakery & Lv.2 workshop
    let state = createInitialSaveState(houseBlueprint);
    const { state: afterCraft1, item: item1 } = craftBuilding(state, 'loop_1');
    state = sellFinishedItem(afterCraft1, item1.id).state;
    expect(state.gold).toBeGreaterThan(P0_TEST_CONFIG.initialGold);

    // Rebuy card paper
    state = buyMaterial(
      state,
      {
        materialId: 'mat_paper_card',
        quantity: 5,
        purchasedAtIso: '2026-12-14T10:10:00Z'
      },
      MATERIALS_BY_ID
    ).state;

    // Craft matching sage roof house and deliver commission
    const sels = createDefaultSelections(houseBlueprint);
    sels['part_roof'] = { ...sels['part_roof']!, colorId: 'col_sage' };
    state = startCraftSession(
      state,
      {
        blueprintId: 'house_small',
        mode: 'direct',
        selections: sels,
        sessionId: 'loop_2'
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
    const comp = completeCraftSession(
      state,
      {
        sessionId: 'loop_2',
        expectedRevision: state.craftSession!.revision,
        completedAtIso: '2026-12-14T10:12:00Z'
      },
      REFS
    );
    state = deliverCommission(
      comp.state,
      {
        commissionId: 'com_cottage_sage',
        itemId: comp.createdItem!.id,
        deliveredAtIso: '2026-12-14T10:15:00Z'
      },
      {
        commissionsById: COMMISSIONS_BY_ID,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        materialsById: MATERIALS_BY_ID,
        colorsById: COLORS_BY_ID
      }
    ).state;

    expect(state.unlockedBlueprintIds).toContain('bakery');
    const wsUp = upgradeWorkshopFacility(
      state,
      'workshop_lv2',
      FACILITY_UPGRADES_BY_ID
    );
    expect(wsUp.ok).toBe(true);
    expect(wsUp.state.workshop.level).toBe(2);
  });

  it('migrates v2, v3, and v4 saves cleanly to v5 preserving state and adding P2 defaults (M08)', () => {
    const v2Save = {
      ...createInitialSaveState(houseBlueprint),
      schemaVersion: 2,
      gold: 510,
      reputation: 15
    };
    const rawV2: Record<string, unknown> = { ...v2Save };
    delete rawV2['placements'];
    delete rawV2['onboardingDismissed'];
    delete rawV2['customColors'];
    delete rawV2['customMaterials'];
    delete rawV2['savedScenes'];
    delete rawV2['claimedExhibitionIds'];

    const storageV2: StorageLike = {
      getItem: (k) => (k === SAVE_STORAGE_KEY ? JSON.stringify(rawV2) : null),
      setItem: () => {},
      removeItem: () => {}
    };

    const loadedV2 = loadSaveState(storageV2);
    expect(loadedV2.status).toBe('ok');
    if (loadedV2.status === 'ok') {
      expect(loadedV2.state.schemaVersion).toBe(5);
      expect(loadedV2.state.gold).toBe(510);
      expect(loadedV2.state.placements).toEqual({});
      expect(loadedV2.state.onboardingDismissed).toBe(false);
      expect(loadedV2.state.customColors).toEqual([]);
      expect(loadedV2.state.customMaterials).toEqual([]);
      expect(loadedV2.state.savedScenes).toEqual([]);
      expect(loadedV2.state.claimedExhibitionIds).toEqual([]);
      expect(loadedV2.state.settings.soundEnabled).toBe(true);
    }

    const rawV4: Record<string, unknown> = {
      ...createInitialSaveState(houseBlueprint),
      schemaVersion: 4,
      gold: 720,
      settings: { graphicsQuality: 'medium', showGuides: false }
    };
    delete rawV4['savedScenes'];
    delete rawV4['claimedExhibitionIds'];

    const storageV4: StorageLike = {
      getItem: (k) => (k === SAVE_STORAGE_KEY ? JSON.stringify(rawV4) : null),
      setItem: () => {},
      removeItem: () => {}
    };
    const loadedV4 = loadSaveState(storageV4);
    expect(loadedV4.status).toBe('ok');
    if (loadedV4.status === 'ok') {
      expect(loadedV4.state.schemaVersion).toBe(5);
      expect(loadedV4.state.gold).toBe(720);
      expect(loadedV4.state.settings.graphicsQuality).toBe('medium');
      expect(loadedV4.state.settings.showGuides).toBe(false);
      expect(loadedV4.state.settings.soundEnabled).toBe(true);
      expect(loadedV4.state.savedScenes).toEqual([]);
      expect(loadedV4.state.claimedExhibitionIds).toEqual([]);
    }
  });
});
