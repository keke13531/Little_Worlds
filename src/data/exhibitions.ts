import type { DioramaCameraState, ExhibitionTierDef } from '../domain/types.ts';

/**
 * UI17 감상 모드용 기본 구도 프리셋 (TEST/TBD)
 */
export const DIORAMA_VIEW_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  camera: DioramaCameraState;
}> = [
  {
    id: 'preset_village_front',
    label: '마을 정면',
    camera: {
      distance: 6.6,
      polar: 0.92,
      azimuth: 0.48,
      targetX: 0,
      targetY: 0.25,
      targetZ: 0
    }
  },
  {
    id: 'preset_village_bird',
    label: '전체 조감',
    camera: {
      distance: 7.4,
      polar: 0.56,
      azimuth: 0.12,
      targetX: 0,
      targetY: 0.15,
      targetZ: 0
    }
  },
  {
    id: 'preset_village_alley',
    label: '골목 시점',
    camera: {
      distance: 5.0,
      polar: 1.12,
      azimuth: -0.68,
      targetX: 0,
      targetY: 0.35,
      targetZ: 0
    }
  }
];

/**
 * UI18 선택 A(능동 보상 수령형) 전시회 마일스톤 (TEST/TBD, 오프라인 시간 보상 없음)
 */
export const P2_EXHIBITION_TIERS: readonly ExhibitionTierDef[] = [
  {
    id: 'exh_cozy_corner',
    name: '작은 모퉁이 전시',
    description:
      '완성한 건물 1채와 소품 또는 길을 함께 배치해 작은 마을의 첫 풍경을 꾸며 보세요.',
    minBuildings: 1,
    minProps: 1,
    minUniqueBlueprints: 2,
    minPlacements: 2,
    rewardGold: 140,
    rewardReputation: 10
  },
  {
    id: 'exh_lane_village',
    name: '골목길 미니어처 전시',
    description:
      '건물 2채 이상을 포함해 서로 다른 도안 3종 이상, 총 5개 이상의 작품으로 골목을 구성해 보세요.',
    minBuildings: 2,
    minProps: 2,
    minUniqueBlueprints: 3,
    minPlacements: 5,
    rewardGold: 260,
    rewardReputation: 15
  },
  {
    id: 'exh_grand_town',
    name: '작은 마을 박람회',
    description:
      '건물 3채 이상과 다양한 소품·길 총 8개 이상의 작품이 어우러진 풍성한 마을을 완성해 보세요.',
    minBuildings: 3,
    minProps: 3,
    minUniqueBlueprints: 4,
    minPlacements: 8,
    rewardGold: 420,
    rewardReputation: 25
  }
];

export const EXHIBITION_TIERS_BY_ID: Record<string, ExhibitionTierDef> =
  Object.fromEntries(P2_EXHIBITION_TIERS.map((t) => [t.id, t]));
