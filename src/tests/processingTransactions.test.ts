import { describe, expect, it } from 'vitest';
import { BLUEPRINTS_BY_ID } from '../data/blueprints.ts';
import { FINISH_OPTIONS_BY_ID } from '../data/finishes.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import { RECIPES_BY_ID } from '../data/recipes.ts';
import { FACILITY_UPGRADES_BY_ID } from '../data/workshopUpgrades.ts';
import { createDefaultSelections } from '../domain/craftRules.ts';
import {
  advanceCraftStage,
  applyPaintStroke,
  completeCraftSession,
  markSessionPartAssembled,
  markSessionPartCut,
  createInitialSaveState,
  startCraftSession
} from '../domain/craftTransactions.ts';
import { upgradeWorkshopFacility } from '../domain/dioramaTransactions.ts';
import {
  blendHexColors,
  executeProcessingRecipe,
  getAllColorsById,
  getAllMaterialsById,
  mixPaintColors
} from '../domain/processingTransactions.ts';
import type { SaveState } from '../domain/types.ts';

function unlockLv3State(): SaveState {
  const house = BLUEPRINTS_BY_ID['house_small']!;
  let state: SaveState = {
    ...createInitialSaveState(house),
    gold: 1000,
    reputation: 50
  };
  // Lv.3 cannot be unlocked without Lv.2 prerequisite
  expect(
    upgradeWorkshopFacility(state, 'workshop_lv3', FACILITY_UPGRADES_BY_ID).ok
  ).toBe(false);

  const lv2 = upgradeWorkshopFacility(
    state,
    'workshop_lv2',
    FACILITY_UPGRADES_BY_ID
  );
  expect(lv2.ok).toBe(true);
  state = lv2.state;

  const lv3 = upgradeWorkshopFacility(
    state,
    'workshop_lv3',
    FACILITY_UPGRADES_BY_ID
  );
  expect(lv3.ok).toBe(true);
  expect(lv3.state.workshop.level).toBe(3);
  return lv3.state;
}

describe('P2-01~P2-03 processing, color mixing, and Lv.3 prerequisite rules', () => {
  it('blocks processing and color mixing below Lv.3 and allows atomically at Lv.3 (R01)', () => {
    const house = BLUEPRINTS_BY_ID['house_small']!;
    const lv1 = createInitialSaveState(house);

    const blockedProc = executeProcessingRecipe(
      lv1,
      'rec_emboss_paper',
      RECIPES_BY_ID,
      MATERIALS_BY_ID,
      '2026-12-14T12:00:00Z'
    );
    expect(blockedProc.ok).toBe(false);
    expect(blockedProc.issues[0]?.code).toBe('WORKSHOP_LEVEL_TOO_LOW');

    const lv3 = unlockLv3State();
    const cardBefore = lv3.inventory['mat_paper_card']!;
    const embossBefore = lv3.inventory['mat_paper_embossed'] ?? 0;

    const proc = executeProcessingRecipe(
      lv3,
      'rec_emboss_paper',
      RECIPES_BY_ID,
      getAllMaterialsById(lv3),
      '2026-12-14T12:01:00Z'
    );
    expect(proc.ok).toBe(true);
    expect(proc.state.inventory['mat_paper_card']).toBe(cardBefore - 2);
    expect(proc.state.inventory['mat_paper_embossed']).toBe(embossBefore + 1);
    expect(
      proc.state.collection['material:mat_paper_embossed']
    ).toBeDefined();
  });

  it('respects reserved materials during processing and supports custom mixed colors in crafting (R01, R05)', () => {
    let state = unlockLv3State();
    const mixedRes = mixPaintColors(
      state,
      'col_cream',
      'col_sage',
      getAllMaterialsById(state),
      getAllColorsById(state),
      '2026-12-14T12:02:00Z'
    );
    expect(mixedRes.ok).toBe(true);
    expect(mixedRes.outputColorId).toBeDefined();
    expect(mixedRes.outputMaterialId).toBeDefined();

    state = mixedRes.state;
    const expectedHex = blendHexColors('#e8dcc5', '#91a18a');
    const mixedColor = getAllColorsById(state)[mixedRes.outputColorId!]!;
    expect(mixedColor.hex).toBe(expectedHex);
    expect(state.inventory[mixedColor.materialId]).toBe(2);

    // Custom mixed color can be used directly when crafting house_small
    const house = BLUEPRINTS_BY_ID['house_small']!;
    const sels = createDefaultSelections(house);
    sels['part_roof'] = {
      ...sels['part_roof']!,
      colorId: mixedColor.id
    };
    const refs = {
      blueprintsById: BLUEPRINTS_BY_ID,
      materialsById: getAllMaterialsById(state),
      colorsById: getAllColorsById(state),
      finishesById: FINISH_OPTIONS_BY_ID
    };

    const started = startCraftSession(
      state,
      {
        blueprintId: 'house_small',
        mode: 'direct',
        selections: sels,
        sessionId: 'mix_craft_1'
      },
      refs
    );
    expect(started.ok).toBe(true);
    let s = started.state;
    for (const p of house.parts) {
      s = markSessionPartCut(s, p.id, house).state;
    }
    s = advanceCraftStage(s, 'assemble', house).state;
    for (const p of house.parts) {
      s = markSessionPartAssembled(s, p.id, house).state;
    }
    s = advanceCraftStage(s, 'paint', house).state;
    for (const p of house.parts.filter((pt) => pt.paintable)) {
      s = applyPaintStroke(s, p.id, 1, house, true).state;
    }
    s = advanceCraftStage(s, 'finish', house).state;
    const done = completeCraftSession(
      s,
      {
        sessionId: 'mix_craft_1',
        expectedRevision: s.craftSession!.revision,
        completedAtIso: '2026-12-14T12:05:00Z'
      },
      refs
    );
    expect(done.ok).toBe(true);
    expect(done.createdItem?.selections['part_roof']?.colorId).toBe(
      mixedColor.id
    );
    expect(done.state.inventory[mixedColor.materialId]).toBe(1);
  });
});
