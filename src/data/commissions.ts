import type { CommissionDef } from '../domain/types.ts';

/**
 * P1 정확한 사양형 의뢰 목록 (기한 및 실패 페널티 없음, 보상 수치는 TEST/TBD)
 */
export const P1_COMMISSIONS: readonly CommissionDef[] = [
  {
    id: 'com_cottage_sage',
    title: '숲길의 작은 세이지 주택',
    clientName: '마을 우체부',
    description:
      '골목 모퉁이에 어울리는 크림색 벽체와 세이지 그린 지붕의 작은 주택을 주문합니다.',
    blueprintId: 'house_small',
    partRequirements: [
      { partId: 'part_walls', materialId: 'mat_paper_card', colorId: 'col_cream' },
      { partId: 'part_roof', colorId: 'col_sage' }
    ],
    rewardGold: 390,
    rewardReputation: 15,
    requiredReputation: 0
  },
  {
    id: 'com_cottage_terracotta',
    title: '오후 햇살 붉은 지붕 집',
    clientName: '은퇴한 목수',
    description:
      '카드지 벽체와 골판지 테라코타 지붕, 더스티 블루 창틀을 맞춘 아담한 집을 원합니다.',
    blueprintId: 'house_small',
    partRequirements: [
      { partId: 'part_walls', materialId: 'mat_paper_card', colorId: 'col_cream' },
      {
        partId: 'part_roof',
        materialId: 'mat_paper_corrugated',
        colorId: 'col_terracotta'
      },
      { partId: 'part_trim', colorId: 'col_dusty_blue' }
    ],
    rewardGold: 410,
    rewardReputation: 15,
    requiredReputation: 0
  },
  {
    id: 'com_bakery_warm',
    title: '크라프트 향기 마을 빵집',
    clientName: '제빵사 마리',
    description:
      '따뜻한 크라프트지 벽체와 테라코타 차양이 돋보이는 작은 빵집 모형을 의뢰합니다.',
    blueprintId: 'bakery',
    partRequirements: [
      { partId: 'part_walls', materialId: 'mat_paper_kraft' },
      { partId: 'part_shopfront', colorId: 'col_terracotta' }
    ],
    rewardGold: 480,
    rewardReputation: 20,
    requiredReputation: 15
  },
  {
    id: 'com_florist_blue',
    title: '이끼 화분이 놓인 꽃집',
    clientName: '원예가 클라라',
    description:
      '스펀지 이끼 진열대와 세이지 그린 지붕을 얹은 산뜻한 꽃집을 만들어 주세요.',
    blueprintId: 'florist',
    partRequirements: [
      { partId: 'part_roof', colorId: 'col_sage' },
      { partId: 'part_shopfront', materialId: 'mat_foliage_sponge' }
    ],
    rewardGold: 520,
    rewardReputation: 25,
    requiredReputation: 30
  },
  {
    id: 'com_cafe_linen',
    title: '바닷빛 차양 테라스 카페',
    clientName: '바리스타 레오',
    description:
      '리넨 직물로 만든 더스티 블루 차양과 로스팅 굴뚝이 있는 아늑한 카페를 주문합니다.',
    blueprintId: 'cafe',
    partRequirements: [
      {
        partId: 'part_shopfront',
        materialId: 'mat_fabric_linen',
        colorId: 'col_dusty_blue'
      },
      { partId: 'part_walls', colorId: 'col_cream' }
    ],
    rewardGold: 560,
    rewardReputation: 20,
    requiredReputation: 45
  },
  {
    id: 'com_bookshop_embossed',
    title: '엠보싱 벽돌 골목 서점',
    clientName: '서점 주인 노아',
    description:
      '전문 공방에서 가공한 엠보싱지 벽체와 세이지 그린 색상이 어우러진 서점 모형을 원합니다.',
    blueprintId: 'bookshop',
    partRequirements: [
      {
        partId: 'part_walls',
        materialId: 'mat_paper_embossed',
        colorId: 'col_sage'
      },
      { partId: 'part_roof', colorId: 'col_terracotta' }
    ],
    rewardGold: 640,
    rewardReputation: 25,
    requiredReputation: 65
  }
];

export const COMMISSIONS_BY_ID: Record<string, CommissionDef> =
  Object.fromEntries(P1_COMMISSIONS.map((c) => [c.id, c]));
