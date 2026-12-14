import type { PropBlueprintDef } from '../domain/types.ts';

/**
 * P1 디오라마 소품(나무·화분·벤치·울타리) 및 지형 모듈(돌길) 정의.
 * MVP Scope 5절 권장안에 따라 복잡한 미니게임 없이 재료를 소비해 즉시 제작한다. (수치는 TEST/TBD)
 */
export const P1_PROP_BLUEPRINTS: readonly PropBlueprintDef[] = [
  {
    id: 'tree',
    name: '작은 나무',
    category: 'prop',
    description: '스펀지 이끼와 발사목 기둥으로 만드는 작은 마을 나무 소품입니다.',
    placementType: 'free',
    requirements: [
      { materialId: 'mat_foliage_sponge', quantity: 1 },
      { materialId: 'mat_wood_balsa', quantity: 1 }
    ],
    baseSalePrice: 52
  },
  {
    id: 'flowerpot',
    name: '화분',
    category: 'prop',
    description: '공예 점토 화분에 작은 식생을 얹어 자유롭게 놓을 수 있는 소품입니다.',
    placementType: 'free',
    requirements: [
      { materialId: 'mat_clay_terracotta', quantity: 1 },
      { materialId: 'mat_foliage_sponge', quantity: 1 }
    ],
    baseSalePrice: 54
  },
  {
    id: 'bench',
    name: '나무 벤치',
    category: 'prop',
    description: '발사 목재 판재를 깎아 조립한 공원용 벤치 소품입니다.',
    placementType: 'free',
    requirements: [{ materialId: 'mat_wood_balsa', quantity: 2 }],
    baseSalePrice: 46
  },
  {
    id: 'fence_wood',
    name: '목재 울타리',
    category: 'prop',
    description: '마을 경계나 정원을 구분하는 그리드 경계형 목재 울타리 모듈입니다.',
    placementType: 'boundary',
    requirements: [{ materialId: 'mat_wood_balsa', quantity: 1 }],
    baseSalePrice: 24
  },
  {
    id: 'road_stone',
    name: '돌길 모듈',
    category: 'terrain',
    description: '인접한 돌길과 자동으로 이어지는 그리드 연결형 마을 돌길 모듈입니다.',
    placementType: 'connected',
    requirements: [{ materialId: 'mat_clay_terracotta', quantity: 1 }],
    baseSalePrice: 26
  },
  {
    id: 'streetlamp',
    name: '가로등',
    category: 'prop',
    description: '따뜻한 등불을 켜 마을 밤거리를 밝히는 발사목·점토 가로등입니다.',
    placementType: 'free',
    requirements: [
      { materialId: 'mat_wood_balsa', quantity: 1 },
      { materialId: 'mat_clay_terracotta', quantity: 1 }
    ],
    baseSalePrice: 48
  },
  {
    id: 'outdoor_table',
    name: '야외 테이블',
    category: 'prop',
    description: '리넨 테이블보와 작은 찻잔이 올라간 카페 앞 야외 테이블입니다.',
    placementType: 'free',
    requirements: [
      { materialId: 'mat_wood_balsa', quantity: 1 },
      { materialId: 'mat_fabric_linen', quantity: 1 }
    ],
    baseSalePrice: 58
  }
];

export const PROP_BLUEPRINTS_BY_ID: Record<string, PropBlueprintDef> =
  Object.fromEntries(P1_PROP_BLUEPRINTS.map((p) => [p.id, p]));
