import type { MaterialDef } from '../domain/types.ts';

/**
 * P0 + P1 + P2 재료 정의 (단가 0은 상점 비매품/가공 전용, TEST/TBD)
 */
export const P0_MATERIALS: readonly MaterialDef[] = [
  {
    id: 'mat_paper_card',
    name: '카드지',
    category: 'paper',
    materialPresetId: 'paper_card',
    description: '무광 섬유질이 살아 있는 단단한 모형용 종이 판재입니다.',
    swatchHex: '#F2EBDD',
    buyPrice: 12,
    unlockCondition: null
  },
  {
    id: 'mat_paper_corrugated',
    name: '골판지',
    category: 'paper',
    materialPresetId: 'paper_corrugated',
    description: '골이 살아 있는 겹친 판재로 지붕이나 두꺼운 벽면에 어울립니다.',
    swatchHex: '#C8B08E',
    buyPrice: 16,
    unlockCondition: null
  },
  {
    id: 'mat_paper_kraft',
    name: '크라프트지',
    category: 'paper',
    materialPresetId: 'paper_kraft',
    description: '따뜻한 갈색 섬유감이 돋보이는 자연스러운 공예용 크라프트지입니다.',
    swatchHex: '#C7A982',
    buyPrice: 14,
    unlockCondition: null
  },
  {
    id: 'mat_paper_embossed',
    name: '엠보싱지',
    category: 'paper',
    materialPresetId: 'paper_embossed',
    description: '전문 공방(Lv.3) 가공대에서 카드지를 눌러 요철 무늬를 낸 고급 질감지입니다.',
    swatchHex: '#F4EDE0',
    buyPrice: 0,
    unlockCondition: '재료 가공으로 획득'
  },
  {
    id: 'mat_wood_balsa',
    name: '발사 목재',
    category: 'wood',
    materialPresetId: 'wood_balsa',
    description: '가볍고 나뭇결이 뚜렷한 공예용 목재로 창틀과 바닥판에 사용합니다.',
    swatchHex: '#B59B7B',
    buyPrice: 18,
    unlockCondition: null
  },
  {
    id: 'mat_clay_terracotta',
    name: '공예 점토',
    category: 'clay',
    materialPresetId: 'clay_matte',
    description: '부드럽게 빚어 굽는 느낌의 소형 화분·장식용 공예 점토입니다.',
    swatchHex: '#C98A74',
    buyPrice: 20,
    unlockCondition: null
  },
  {
    id: 'mat_foliage_sponge',
    name: '스펀지 이끼',
    category: 'foliage',
    materialPresetId: 'foliage_sponge',
    description: '다공성 질감으로 작은 잎과 화분 식생을 표현하는 조경 재료입니다.',
    swatchHex: '#7E966C',
    buyPrice: 22,
    unlockCondition: null
  },
  {
    id: 'mat_fabric_linen',
    name: '리넨 직물',
    category: 'fabric',
    materialPresetId: 'fabric_linen',
    description: '부드러운 직조감이 살아 있는 천으로 상점 차양과 테이블보에 쓰입니다.',
    swatchHex: '#E5D8C3',
    buyPrice: 20,
    unlockCondition: null
  },
  {
    id: 'mat_paint_cream',
    name: '크림 물감',
    category: 'paint',
    materialPresetId: 'paint',
    description: '종이와 목재 결을 가리지 않고 부드럽게 스미는 따뜻한 크림색 물감입니다.',
    swatchHex: '#E8DCC5',
    buyPrice: 15,
    unlockCondition: null
  },
  {
    id: 'mat_paint_terracotta',
    name: '테라코타 물감',
    category: 'paint',
    materialPresetId: 'paint',
    description: '유럽풍 기와와 벽돌 지붕에 어울리는 따뜻한 붉은 흙빛 물감입니다.',
    swatchHex: '#C48D79',
    buyPrice: 15,
    unlockCondition: null
  },
  {
    id: 'mat_paint_sage',
    name: '세이지 그린 물감',
    category: 'paint',
    materialPresetId: 'paint',
    description: '차분한 풀빛을 더해주는 수공예 아크릴 물감입니다.',
    swatchHex: '#91A18A',
    buyPrice: 15,
    unlockCondition: null
  },
  {
    id: 'mat_paint_dusty_blue',
    name: '더스티 블루 물감',
    category: 'paint',
    materialPresetId: 'paint',
    description: '창틀과 덧문에 정갈한 포인트를 주는 차분한 푸른빛 물감입니다.',
    swatchHex: '#8CABB5',
    buyPrice: 15,
    unlockCondition: null
  }
];

export const MATERIALS_BY_ID: Record<string, MaterialDef> = Object.fromEntries(
  P0_MATERIALS.map((mat) => [mat.id, mat])
);
