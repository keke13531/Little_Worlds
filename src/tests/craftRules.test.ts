import { describe, expect, it } from 'vitest';
import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { BLUEPRINTS_BY_ID } from '../data/blueprints.ts';
import { COLORS_BY_ID } from '../data/colors.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import {
  canUseQuickCraft,
  computeRequirements,
  createDefaultSelections,
  isSafeNonNegativeInt,
  validateCraftStart
} from '../domain/craftRules.ts';

const houseBlueprint = BLUEPRINTS_BY_ID['house_small']!;

describe('P0-03 craftRules', () => {
  it('validates safe non-negative integers and rejects NaN, negative, or float values', () => {
    expect(isSafeNonNegativeInt(0)).toBe(true);
    expect(isSafeNonNegativeInt(12)).toBe(true);
    expect(isSafeNonNegativeInt(-1)).toBe(false);
    expect(isSafeNonNegativeInt(1.5)).toBe(false);
    expect(isSafeNonNegativeInt(Number.NaN)).toBe(false);
    expect(isSafeNonNegativeInt(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('locks quick craft before first direct completion and unlocks after mastery (C02)', () => {
    expect(canUseQuickCraft('house_small', [])).toBe(false);
    expect(canUseQuickCraft('house_small', ['house_small'])).toBe(true);

    const lockedResult = validateCraftStart({
      blueprint: houseBlueprint,
      mode: 'quick',
      selections: createDefaultSelections(houseBlueprint),
      inventory: { ...P0_TEST_CONFIG.initialInventorySufficient },
      unlockedBlueprintIds: ['house_small'],
      masteredBlueprintIds: [],
      materialsById: MATERIALS_BY_ID,
      colorsById: COLORS_BY_ID
    });
    expect(lockedResult.ok).toBe(false);
    expect(lockedResult.issues.some((i) => i.code === 'QUICK_CRAFT_LOCKED')).toBe(
      true
    );

    const unlockedResult = validateCraftStart({
      blueprint: houseBlueprint,
      mode: 'quick',
      selections: createDefaultSelections(houseBlueprint),
      inventory: { ...P0_TEST_CONFIG.initialInventorySufficient },
      unlockedBlueprintIds: ['house_small'],
      masteredBlueprintIds: ['house_small'],
      materialsById: MATERIALS_BY_ID,
      colorsById: COLORS_BY_ID
    });
    expect(unlockedResult.ok).toBe(true);
  });

  it('aggregates identical material and paint requirements across multiple parts (D05 / C03)', () => {
    const selections = createDefaultSelections(houseBlueprint);
    // part_base (1 wood_balsa) + part_trim (3 wood_balsa) = 4 mat_wood_balsa
    // part_walls (4 paper_card) + part_chimney (1 paper_card) = 5 mat_paper_card
    // part_walls (col_cream) + part_chimney (col_cream) = 2 mat_paint_cream
    const reqs = computeRequirements(
      houseBlueprint,
      selections,
      MATERIALS_BY_ID,
      COLORS_BY_ID,
      { ...P0_TEST_CONFIG.initialInventorySufficient }
    );

    const byId = Object.fromEntries(reqs.map((r) => [r.materialId, r]));
    expect(byId['mat_wood_balsa']?.required).toBe(4);
    expect(byId['mat_paper_card']?.required).toBe(5);
    expect(byId['mat_paper_corrugated']?.required).toBe(2);
    expect(byId['mat_paint_cream']?.required).toBe(2);
    expect(byId['mat_paint_terracotta']?.required).toBe(1);
    expect(byId['mat_paint_dusty_blue']?.required).toBe(1);
  });

  it('blocks craft start and reports exact shortages when inventory is insufficient (C04)', () => {
    const result = validateCraftStart({
      blueprint: houseBlueprint,
      mode: 'direct',
      selections: createDefaultSelections(houseBlueprint),
      inventory: { ...P0_TEST_CONFIG.initialInventoryShortage },
      unlockedBlueprintIds: ['house_small'],
      masteredBlueprintIds: [],
      materialsById: MATERIALS_BY_ID,
      colorsById: COLORS_BY_ID
    });

    expect(result.ok).toBe(false);
    const shortages = result.issues.filter(
      (i) => i.code === 'INSUFFICIENT_MATERIAL'
    );
    expect(shortages.length).toBeGreaterThan(0);

    const cardShortage = shortages.find(
      (s) => s.materialId === 'mat_paper_card'
    );
    expect(cardShortage?.required).toBe(5);
    expect(cardShortage?.available).toBe(2);
  });

  it('rejects incompatible materials, invalid colors, and invalid inventory numbers', () => {
    const selections = createDefaultSelections(houseBlueprint);
    selections['part_base'] = {
      materialId: 'mat_paper_card', // wood_balsa only!
      colorId: null
    };
    selections['part_walls'] = {
      materialId: 'mat_paper_card',
      colorId: 'col_nonexistent'
    };

    const result = validateCraftStart({
      blueprint: houseBlueprint,
      mode: 'direct',
      selections,
      inventory: {
        ...P0_TEST_CONFIG.initialInventorySufficient,
        mat_paper_corrugated: -3
      },
      unlockedBlueprintIds: ['house_small'],
      masteredBlueprintIds: [],
      materialsById: MATERIALS_BY_ID,
      colorsById: COLORS_BY_ID
    });

    expect(result.ok).toBe(false);
    expect(
      result.issues.some((i) => i.code === 'INCOMPATIBLE_MATERIAL')
    ).toBe(true);
    expect(result.issues.some((i) => i.code === 'INVALID_COLOR')).toBe(true);
    expect(result.issues.some((i) => i.code === 'INVALID_QUANTITY')).toBe(true);
  });
});
