import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS_BY_ID } from '../data/blueprints.ts';
import { COLORS_BY_ID } from '../data/colors.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import { createDefaultSelections } from '../domain/craftRules.ts';
import type { MaterialFactory } from '../rendering/materialFactory.ts';
import { ModelFactory } from '../rendering/modelFactory.ts';

function createStubMaterialFactory(): MaterialFactory {
  const mat = new THREE.MeshStandardMaterial();
  return {
    getCraftMaterial: () => mat,
    getWindowBackingMaterial: () => mat,
    dispose: () => mat.dispose()
  } as unknown as MaterialFactory;
}

describe('P0-02, P0-07 & P1-02 ModelFactory', () => {
  it('builds house_small with all 5 part groups within the low-poly triangle budget', () => {
    const blueprint = BLUEPRINTS_BY_ID['house_small']!;
    const stubFactory = createStubMaterialFactory();
    const modelFactory = new ModelFactory(stubFactory);

    const built = modelFactory.buildHouseModel({
      blueprint,
      selections: createDefaultSelections(blueprint),
      materialsById: MATERIALS_BY_ID,
      colorsById: COLORS_BY_ID
    });

    const childNames = built.root.children.map((child) => child.name);
    expect(childNames).toEqual([
      'part_base',
      'part_walls',
      'part_roof',
      'part_trim',
      'part_chimney'
    ]);
    expect(built.finishGroup).toBeNull();
    expect(built.triangleCount).toBeGreaterThanOrEqual(500);
    expect(built.triangleCount).toBeLessThanOrEqual(2000);

    built.dispose();
    stubFactory.dispose();
  });

  it('builds bakery, florist, cafe, and bookshop with part_shopfront within shop triangle budget (E04)', () => {
    const stubFactory = createStubMaterialFactory();
    const modelFactory = new ModelFactory(stubFactory);

    for (const bpId of ['bakery', 'florist', 'cafe', 'bookshop'] as const) {
      const bp = BLUEPRINTS_BY_ID[bpId]!;
      const built = modelFactory.buildHouseModel({
        blueprint: bp,
        selections: createDefaultSelections(bp),
        materialsById: MATERIALS_BY_ID,
        colorsById: COLORS_BY_ID
      });

      expect(built.partGroups['part_shopfront']).toBeDefined();
      expect(built.triangleCount).toBeLessThanOrEqual(3000);
      built.dispose();
    }

    stubFactory.dispose();
  });

  it('adds finish_window_box group only when optional finish is selected (C13, C14)', () => {
    const blueprint = BLUEPRINTS_BY_ID['house_small']!;
    const stubFactory = createStubMaterialFactory();
    const modelFactory = new ModelFactory(stubFactory);

    const builtWithFinish = modelFactory.buildHouseModel({
      blueprint,
      selections: createDefaultSelections(blueprint),
      finishSelections: { finishOptionId: 'fin_window_box' },
      materialsById: MATERIALS_BY_ID,
      colorsById: COLORS_BY_ID
    });

    expect(builtWithFinish.finishGroup?.name).toBe('finish_window_box');
    expect(builtWithFinish.triangleCount).toBeLessThanOrEqual(2000);

    builtWithFinish.dispose();
    stubFactory.dispose();
  });
});
