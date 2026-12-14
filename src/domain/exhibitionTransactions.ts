import type { CommandOutcome } from './craftTransactions.ts';
import type {
  DioramaCameraState,
  DioramaSceneSnapshot,
  ExhibitionTierDef,
  PropBlueprintDef,
  SaveState
} from './types.ts';

export interface ExhibitionStats {
  buildingCount: number;
  propCount: number;
  uniqueBlueprintCount: number;
  totalPlacements: number;
}

export function computeDioramaExhibitionStats(
  state: SaveState,
  propsById: Record<string, PropBlueprintDef>
): ExhibitionStats {
  const placements = Object.values(state.placements);
  let buildingCount = 0;
  let propCount = 0;
  const uniqueBlueprints = new Set<string>();

  for (const plc of placements) {
    uniqueBlueprints.add(plc.blueprintId);
    if (propsById[plc.blueprintId]) {
      propCount += 1;
    } else {
      buildingCount += 1;
    }
  }

  return {
    buildingCount,
    propCount,
    uniqueBlueprintCount: uniqueBlueprints.size,
    totalPlacements: placements.length
  };
}

export function isExhibitionEligible(
  tier: ExhibitionTierDef,
  stats: ExhibitionStats
): boolean {
  return (
    stats.buildingCount >= tier.minBuildings &&
    stats.propCount >= tier.minProps &&
    stats.uniqueBlueprintCount >= tier.minUniqueBlueprints &&
    stats.totalPlacements >= tier.minPlacements
  );
}

/**
 * UI18 선택 A: 디오라마 구성 조건을 충족한 전시 마일스톤을 1회 능동 수령한다.
 * (오프라인 시간 경과 수익/자동 타이머 없음)
 */
export function claimExhibitionReward(
  state: SaveState,
  tierId: string,
  tiersById: Record<string, ExhibitionTierDef>,
  propsById: Record<string, PropBlueprintDef>
): CommandOutcome {
  const tier = tiersById[tierId];
  if (!tier) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'EXHIBITION_NOT_FOUND',
          message: '존재하지 않는 전시 마일스톤입니다.'
        }
      ]
    };
  }

  if (state.claimedExhibitionIds.includes(tier.id)) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'EXHIBITION_ALREADY_CLAIMED',
          message: '이미 보상을 수령한 전시 마일스톤입니다.'
        }
      ]
    };
  }

  const stats = computeDioramaExhibitionStats(state, propsById);
  if (!isExhibitionEligible(tier, stats)) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'EXHIBITION_NOT_ELIGIBLE',
          message: `전시 조건을 아직 충족하지 못했습니다. (건물 ${stats.buildingCount}/${tier.minBuildings}, 소품·길 ${stats.propCount}/${tier.minProps}, 총 배치 ${stats.totalPlacements}/${tier.minPlacements})`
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
      gold: state.gold + tier.rewardGold,
      reputation: state.reputation + tier.rewardReputation,
      claimedExhibitionIds: [...state.claimedExhibitionIds, tier.id]
    }
  };
}

const MAX_SAVED_SCENES = 6;

export function saveDioramaSceneSnapshot(
  state: SaveState,
  params: {
    id: string;
    name: string;
    camera: DioramaCameraState;
    savedAtIso: string;
  }
): CommandOutcome {
  const trimmedName = params.name.trim() || `감상 구도 ${state.savedScenes.length + 1}`;
  const snapshot: DioramaSceneSnapshot = {
    id: params.id,
    name: trimmedName,
    camera: { ...params.camera },
    savedAt: params.savedAtIso
  };

  const filtered = state.savedScenes.filter((s) => s.id !== params.id);
  const nextScenes = [snapshot, ...filtered].slice(0, MAX_SAVED_SCENES);

  return {
    ok: true,
    issues: [],
    state: {
      ...state,
      revision: state.revision + 1,
      savedScenes: nextScenes
    }
  };
}

export function deleteDioramaSceneSnapshot(
  state: SaveState,
  sceneId: string
): CommandOutcome {
  if (!state.savedScenes.some((s) => s.id === sceneId)) {
    return {
      ok: false,
      state,
      issues: [
        {
          code: 'SCENE_NOT_FOUND',
          message: '저장된 감상 장면을 찾을 수 없습니다.'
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
      savedScenes: state.savedScenes.filter((s) => s.id !== sceneId)
    }
  };
}
