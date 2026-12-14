import type { QuantityMap, Settings } from '../domain/types.ts';

/**
 * P0/P1 테스트 및 초기 밸런스 설정값 (TEST/TBD)
 * 정식 경제 수치는 P1-09 검증 후 최종 조정한다.
 */
export const P0_TEST_CONFIG = {
  workshop: {
    level: 1,
    name: '작은 작업실',
    lv2Name: '미니어처 공방',
    lv3Name: '전문 공방'
  },
  // TEST/TBD: P1 디오라마 그리드 설정 (8 x 6 셀, 셀 크기 0.68)
  diorama: {
    gridCols: 8,
    gridRows: 6,
    cellSize: 0.68,
    buildingFootprintSize: 2
  },
  // TEST/TBD: P1/P2 시작 자금 및 초기 재료 (보관 중심 플레이에서도 정체되지 않도록 설정)
  initialGold: 360,
  initialReputation: 0,
  initialInventorySufficient: {
    mat_paper_card: 16,
    mat_paper_corrugated: 10,
    mat_paper_kraft: 10,
    mat_paper_embossed: 0,
    mat_wood_balsa: 14,
    mat_clay_terracotta: 6,
    mat_foliage_sponge: 6,
    mat_fabric_linen: 4,
    mat_paint_cream: 10,
    mat_paint_terracotta: 10,
    mat_paint_sage: 10,
    mat_paint_dusty_blue: 10
  } satisfies QuantityMap,
  // TEST/TBD: C04 재료 부족 차단 검증용 재고 프리셋
  initialInventoryShortage: {
    mat_paper_card: 2,
    mat_paper_corrugated: 1,
    mat_paper_kraft: 1,
    mat_paper_embossed: 0,
    mat_wood_balsa: 2,
    mat_clay_terracotta: 0,
    mat_foliage_sponge: 0,
    mat_fabric_linen: 0,
    mat_paint_cream: 1,
    mat_paint_terracotta: 1,
    mat_paint_sage: 0,
    mat_paint_dusty_blue: 1
  } satisfies QuantityMap,
  defaultSettings: {
    graphicsQuality: 'high',
    showGuides: true,
    soundEnabled: true,
    soundVolume: 0.7
  } satisfies Settings,
  // TEST/TBD: 렌더링/카메라 기본값
  camera: {
    minDistance: 2.6,
    maxDistance: 7.2,
    defaultDistance: 4.35,
    defaultPolar: 1.04,
    defaultAzimuth: 0.68
  }
} as const;
