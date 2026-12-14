import { describe, expect, it } from 'vitest';
import { BLUEPRINTS_BY_ID } from '../data/blueprints.ts';
import { EXHIBITION_TIERS_BY_ID } from '../data/exhibitions.ts';
import { MATERIALS_BY_ID } from '../data/materials.ts';
import { PROP_BLUEPRINTS_BY_ID } from '../data/props.ts';
import { createInitialSaveState } from '../domain/craftTransactions.ts';
import {
  craftSimpleProp,
  placeItemOnDiorama
} from '../domain/dioramaTransactions.ts';
import {
  claimExhibitionReward,
  computeDioramaExhibitionStats,
  deleteDioramaSceneSnapshot,
  saveDioramaSceneSnapshot
} from '../domain/exhibitionTransactions.ts';
import type { FinishedItem, SaveState } from '../domain/types.ts';

function addPlacedHouse(state: SaveState, itemId: string, x: number, z: number): SaveState {
  const houseItem: FinishedItem = {
    id: itemId,
    itemKind: 'building',
    blueprintId: 'house_small',
    mode: 'direct',
    selections: {},
    finishSelections: { finishOptionId: null },
    salePrice: 290,
    createdFromSessionId: `sess_${itemId}`,
    location: 'storage',
    createdAt: '2026-12-14T12:00:00Z'
  };
  const withItem: SaveState = {
    ...state,
    items: {
      ...state.items,
      [itemId]: houseItem
    }
  };
  const placed = placeItemOnDiorama(
    withItem,
    {
      itemId,
      placementId: `plc_${itemId}`,
      x,
      z,
      rotationDeg: 0
    },
    PROP_BLUEPRINTS_BY_ID
  );
  expect(placed.ok).toBe(true);
  return placed.state;
}

describe('P2-04 & P2-05 Diorama View Snapshots & Active Exhibition Rewards (UI17, UI18)', () => {
  it('evaluates exhibition eligibility, grants gold+reputation once, and prevents duplicate claims', () => {
    const house = BLUEPRINTS_BY_ID['house_small']!;
    let state = createInitialSaveState(house);

    // Initially ineligible (0 placements)
    const blocked = claimExhibitionReward(
      state,
      'exh_cozy_corner',
      EXHIBITION_TIERS_BY_ID,
      PROP_BLUEPRINTS_BY_ID
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.issues[0]?.code).toBe('EXHIBITION_NOT_ELIGIBLE');

    // Place 1 house + 1 tree -> satisfies exh_cozy_corner
    state = addPlacedHouse(state, 'h_1', 1, 1);
    const propRes = craftSimpleProp(
      state,
      {
        propId: 'tree',
        itemId: 'p_1',
        craftedAtIso: '2026-12-14T12:01:00Z'
      },
      PROP_BLUEPRINTS_BY_ID,
      MATERIALS_BY_ID
    );
    expect(propRes.ok).toBe(true);
    state = placeItemOnDiorama(
      propRes.state,
      {
        itemId: 'p_1',
        placementId: 'plc_p1',
        x: 1.8,
        z: 1.2,
        rotationDeg: 0
      },
      PROP_BLUEPRINTS_BY_ID
    ).state;

    const stats = computeDioramaExhibitionStats(state, PROP_BLUEPRINTS_BY_ID);
    expect(stats.buildingCount).toBe(1);
    expect(stats.propCount).toBe(1);
    expect(stats.totalPlacements).toBe(2);

    const goldBefore = state.gold;
    const repBefore = state.reputation;
    const claimed = claimExhibitionReward(
      state,
      'exh_cozy_corner',
      EXHIBITION_TIERS_BY_ID,
      PROP_BLUEPRINTS_BY_ID
    );
    expect(claimed.ok).toBe(true);
    expect(claimed.state.gold).toBe(goldBefore + 140);
    expect(claimed.state.reputation).toBe(repBefore + 10);
    expect(claimed.state.claimedExhibitionIds).toContain('exh_cozy_corner');

    // Duplicate claim blocked
    const dup = claimExhibitionReward(
      claimed.state,
      'exh_cozy_corner',
      EXHIBITION_TIERS_BY_ID,
      PROP_BLUEPRINTS_BY_ID
    );
    expect(dup.ok).toBe(false);
    expect(dup.issues[0]?.code).toBe('EXHIBITION_ALREADY_CLAIMED');
  });

  it('saves, caps at 6, and deletes diorama view snapshots cleanly', () => {
    const house = BLUEPRINTS_BY_ID['house_small']!;
    let state = createInitialSaveState(house);

    for (let i = 1; i <= 7; i += 1) {
      const saved = saveDioramaSceneSnapshot(state, {
        id: `sc_${i}`,
        name: `장면 ${i}`,
        camera: {
          distance: 6.5,
          polar: 0.9,
          azimuth: i * 0.2,
          targetX: 0,
          targetY: 0.2,
          targetZ: 0
        },
        savedAtIso: '2026-12-14T12:10:00Z'
      });
      expect(saved.ok).toBe(true);
      state = saved.state;
    }

    expect(state.savedScenes.length).toBe(6);
    expect(state.savedScenes[0]?.id).toBe('sc_7');

    const deleted = deleteDioramaSceneSnapshot(state, 'sc_7');
    expect(deleted.ok).toBe(true);
    expect(deleted.state.savedScenes.length).toBe(5);
    expect(
      deleteDioramaSceneSnapshot(deleted.state, 'sc_missing').ok
    ).toBe(false);
  });
});
