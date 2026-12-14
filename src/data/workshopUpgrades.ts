import type { FacilityUpgradeDef } from '../domain/types.ts';

/**
 * P1~P2 공방 성장 단계 정의 (비용·평판 조건은 TEST/TBD)
 * 평판은 누적 조건이며 소비되지 않는다.
 */
export const P1_FACILITY_UPGRADES: readonly FacilityUpgradeDef[] = [
  {
    id: 'workshop_lv2',
    level: 2,
    name: '미니어처 공방 확장',
    description:
      '정돈된 목재 수납 선반과 정밀 작업대 조명을 갖추어 더 쾌적한 미니어처 공방으로 성장합니다.',
    benefitSummary:
      '공방 Lv.2 승급 · 작업대 수납 선반 및 조명 외관 자동 업그레이드',
    costGold: 260,
    requiredReputation: 15
  },
  {
    id: 'workshop_lv3',
    level: 3,
    name: '전문 공방 (가공·조색대)',
    description:
      '재료 가공 프레스와 조색 팔레트 구역을 마련해 엠보싱지 제작과 물감 혼합 조색이 가능해집니다.',
    benefitSummary:
      '공방 Lv.3 승급 · 재료 가공 및 물감 조색(UI11) 해금 · 공방 안료 선반 추가',
    costGold: 420,
    requiredReputation: 40,
    prerequisiteFacilityId: 'workshop_lv2'
  }
];

export const FACILITY_UPGRADES_BY_ID: Record<string, FacilityUpgradeDef> =
  Object.fromEntries(P1_FACILITY_UPGRADES.map((u) => [u.id, u]));
