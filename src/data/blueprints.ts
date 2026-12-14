import type { BlueprintDef } from '../domain/types.ts';

/**
 * P0 + P1 건물 도안 목록 (작은 주택, 빵집, 꽃집)
 * 레시피·판매가·해금 평판 수치는 TEST/TBD 값이다.
 */
export const P0_BLUEPRINTS: readonly BlueprintDef[] = [
  {
    id: 'house_small',
    name: '작은 주택',
    category: 'building',
    description:
      '따뜻한 박공지붕과 돌출된 목재 창틀이 특징인 유럽풍 작은 마을의 기본 미니어처 주택입니다.',
    finishSlotIds: ['fin_window_box'],
    baseSalePrice: 290,
    requiredReputation: 0,
    unlockCondition: null,
    placementType: 'grid',
    parts: [
      {
        id: 'part_base',
        name: '바닥판',
        meshKey: 'house_base',
        role: 'base',
        quantity: 1,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: false,
        defaultColorId: null,
        snapTransform: { position: [0, 0.04, 0], rotation: [0, 0, 0] },
        prerequisites: []
      },
      {
        id: 'part_walls',
        name: '벽체 (4면)',
        meshKey: 'house_walls',
        role: 'wall',
        quantity: 4,
        compatibleMaterialIds: [
          'mat_paper_card',
          'mat_paper_kraft',
          'mat_paper_corrugated',
          'mat_paper_embossed'
        ],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_base']
      },
      {
        id: 'part_roof',
        name: '박공 지붕 (2면)',
        meshKey: 'house_roof',
        role: 'roof',
        quantity: 2,
        compatibleMaterialIds: [
          'mat_paper_corrugated',
          'mat_paper_card',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_paper_corrugated',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0, 0.98, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_trim',
        name: '창틀·문',
        meshKey: 'house_trim',
        role: 'trim',
        quantity: 3,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: true,
        defaultColorId: 'col_dusty_blue',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_chimney',
        name: '굴뚝',
        meshKey: 'house_chimney',
        role: 'chimney',
        quantity: 1,
        compatibleMaterialIds: [
          'mat_paper_card',
          'mat_paper_kraft',
          'mat_paper_corrugated',
          'mat_paper_embossed'
        ],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0.46, 1.15, -0.25], rotation: [0, 0, 0] },
        prerequisites: ['part_roof']
      }
    ]
  },
  {
    id: 'bakery',
    name: '빵집',
    category: 'building',
    description:
      '줄무늬 차양과 빵 진열 쇼윈도, 나무 간판이 달린 따뜻한 마을 베이커리 미니어처입니다.',
    finishSlotIds: ['fin_window_box'],
    baseSalePrice: 360,
    requiredReputation: 15,
    unlockCondition: '평판 15 달성 시 해금',
    placementType: 'grid',
    parts: [
      {
        id: 'part_base',
        name: '바닥판',
        meshKey: 'bakery_base',
        role: 'base',
        quantity: 1,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: false,
        defaultColorId: null,
        snapTransform: { position: [0, 0.04, 0], rotation: [0, 0, 0] },
        prerequisites: []
      },
      {
        id: 'part_walls',
        name: '벽체 (4면)',
        meshKey: 'bakery_walls',
        role: 'wall',
        quantity: 4,
        compatibleMaterialIds: [
          'mat_paper_kraft',
          'mat_paper_card',
          'mat_paper_corrugated'
        ],
        defaultMaterialId: 'mat_paper_kraft',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_base']
      },
      {
        id: 'part_roof',
        name: '박공 지붕 (2면)',
        meshKey: 'bakery_roof',
        role: 'roof',
        quantity: 2,
        compatibleMaterialIds: [
          'mat_paper_corrugated',
          'mat_paper_card',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_paper_corrugated',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0, 0.98, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_trim',
        name: '쇼윈도·문',
        meshKey: 'bakery_trim',
        role: 'trim',
        quantity: 3,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: true,
        defaultColorId: 'col_dusty_blue',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_chimney',
        name: '화덕 굴뚝',
        meshKey: 'bakery_chimney',
        role: 'chimney',
        quantity: 1,
        compatibleMaterialIds: ['mat_clay_terracotta', 'mat_paper_card'],
        defaultMaterialId: 'mat_clay_terracotta',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0.46, 1.15, -0.25], rotation: [0, 0, 0] },
        prerequisites: ['part_roof']
      },
      {
        id: 'part_shopfront',
        name: '차양·빵집 간판',
        meshKey: 'bakery_shopfront',
        role: 'shopfront',
        quantity: 2,
        compatibleMaterialIds: ['mat_paper_card', 'mat_paper_kraft'],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0, 0.5, 0.65], rotation: [0, 0, 0] },
        prerequisites: ['part_trim']
      }
    ]
  },
  {
    id: 'florist',
    name: '꽃집',
    category: 'building',
    description:
      '햇살이 드는 큰 창과 나무 꽃 진열대, 풍성한 이끼 장식이 어우러진 마을 꽃집 미니어처입니다.',
    finishSlotIds: ['fin_window_box'],
    baseSalePrice: 390,
    requiredReputation: 30,
    unlockCondition: '평판 30 달성 시 해금',
    placementType: 'grid',
    parts: [
      {
        id: 'part_base',
        name: '바닥판',
        meshKey: 'florist_base',
        role: 'base',
        quantity: 1,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: false,
        defaultColorId: null,
        snapTransform: { position: [0, 0.04, 0], rotation: [0, 0, 0] },
        prerequisites: []
      },
      {
        id: 'part_walls',
        name: '벽체 (4면)',
        meshKey: 'florist_walls',
        role: 'wall',
        quantity: 4,
        compatibleMaterialIds: [
          'mat_paper_card',
          'mat_paper_kraft',
          'mat_paper_corrugated',
          'mat_paper_embossed'
        ],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_base']
      },
      {
        id: 'part_roof',
        name: '박공 지붕 (2면)',
        meshKey: 'florist_roof',
        role: 'roof',
        quantity: 2,
        compatibleMaterialIds: [
          'mat_paper_corrugated',
          'mat_paper_card',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_paper_corrugated',
        paintable: true,
        defaultColorId: 'col_sage',
        snapTransform: { position: [0, 0.98, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_trim',
        name: '온실 창틀·문',
        meshKey: 'florist_trim',
        role: 'trim',
        quantity: 3,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: true,
        defaultColorId: 'col_sage',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_chimney',
        name: '굴뚝',
        meshKey: 'florist_chimney',
        role: 'chimney',
        quantity: 1,
        compatibleMaterialIds: ['mat_paper_card', 'mat_paper_kraft'],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0.46, 1.15, -0.25], rotation: [0, 0, 0] },
        prerequisites: ['part_roof']
      },
      {
        id: 'part_shopfront',
        name: '꽃 진열대·차양',
        meshKey: 'florist_shopfront',
        role: 'shopfront',
        quantity: 2,
        compatibleMaterialIds: ['mat_foliage_sponge', 'mat_wood_balsa'],
        defaultMaterialId: 'mat_foliage_sponge',
        paintable: true,
        defaultColorId: 'col_dusty_blue',
        snapTransform: { position: [0, 0.35, 0.68], rotation: [0, 0, 0] },
        prerequisites: ['part_trim']
      }
    ]
  },
  {
    id: 'cafe',
    name: '카페',
    category: 'building',
    description:
      '우드 테라스 데크와 리넨 직물 차양, 커피 컵 간판이 돋보이는 아늑한 마을 카페입니다.',
    finishSlotIds: ['fin_window_box'],
    baseSalePrice: 440,
    requiredReputation: 45,
    unlockCondition: '평판 45 달성 시 해금',
    placementType: 'grid',
    parts: [
      {
        id: 'part_base',
        name: '바닥·테라스 데크',
        meshKey: 'cafe_base',
        role: 'base',
        quantity: 1,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: false,
        defaultColorId: null,
        snapTransform: { position: [0, 0.04, 0], rotation: [0, 0, 0] },
        prerequisites: []
      },
      {
        id: 'part_walls',
        name: '벽체 (4면)',
        meshKey: 'cafe_walls',
        role: 'wall',
        quantity: 4,
        compatibleMaterialIds: [
          'mat_paper_card',
          'mat_paper_kraft',
          'mat_paper_embossed'
        ],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_base']
      },
      {
        id: 'part_roof',
        name: '2단 박공 지붕',
        meshKey: 'cafe_roof',
        role: 'roof',
        quantity: 2,
        compatibleMaterialIds: [
          'mat_paper_corrugated',
          'mat_paper_card',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_paper_corrugated',
        paintable: true,
        defaultColorId: 'col_dusty_blue',
        snapTransform: { position: [0, 0.98, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_trim',
        name: '통창·테라스 난간',
        meshKey: 'cafe_trim',
        role: 'trim',
        quantity: 3,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_chimney',
        name: '로스팅 굴뚝',
        meshKey: 'cafe_chimney',
        role: 'chimney',
        quantity: 1,
        compatibleMaterialIds: ['mat_clay_terracotta', 'mat_paper_card'],
        defaultMaterialId: 'mat_clay_terracotta',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0.46, 1.15, -0.25], rotation: [0, 0, 0] },
        prerequisites: ['part_roof']
      },
      {
        id: 'part_shopfront',
        name: '리넨 차양·커피 간판',
        meshKey: 'cafe_shopfront',
        role: 'shopfront',
        quantity: 2,
        compatibleMaterialIds: ['mat_fabric_linen', 'mat_paper_card'],
        defaultMaterialId: 'mat_fabric_linen',
        paintable: true,
        defaultColorId: 'col_dusty_blue',
        snapTransform: { position: [0, 0.5, 0.65], rotation: [0, 0, 0] },
        prerequisites: ['part_trim']
      }
    ]
  },
  {
    id: 'bookshop',
    name: '서점',
    category: 'building',
    description:
      '돌출된 2층 서재 베이 윈도우와 외부 목재 책 진열대가 있는 고풍스러운 마을 서점입니다.',
    finishSlotIds: ['fin_window_box'],
    baseSalePrice: 480,
    requiredReputation: 65,
    unlockCondition: '평판 65 달성 시 해금',
    placementType: 'grid',
    parts: [
      {
        id: 'part_base',
        name: '바닥판',
        meshKey: 'bookshop_base',
        role: 'base',
        quantity: 1,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: false,
        defaultColorId: null,
        snapTransform: { position: [0, 0.04, 0], rotation: [0, 0, 0] },
        prerequisites: []
      },
      {
        id: 'part_walls',
        name: '벽체 (4면)',
        meshKey: 'bookshop_walls',
        role: 'wall',
        quantity: 4,
        compatibleMaterialIds: [
          'mat_paper_embossed',
          'mat_paper_card',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_paper_kraft',
        paintable: true,
        defaultColorId: 'col_sage',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_base']
      },
      {
        id: 'part_roof',
        name: '높은 박공 지붕',
        meshKey: 'bookshop_roof',
        role: 'roof',
        quantity: 2,
        compatibleMaterialIds: [
          'mat_paper_corrugated',
          'mat_paper_card',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_paper_corrugated',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0, 0.98, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_trim',
        name: '서재 돌출창·문',
        meshKey: 'bookshop_trim',
        role: 'trim',
        quantity: 3,
        compatibleMaterialIds: ['mat_wood_balsa'],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0, 0.08, 0], rotation: [0, 0, 0] },
        prerequisites: ['part_walls']
      },
      {
        id: 'part_chimney',
        name: '굴뚝',
        meshKey: 'bookshop_chimney',
        role: 'chimney',
        quantity: 1,
        compatibleMaterialIds: ['mat_paper_card', 'mat_paper_kraft'],
        defaultMaterialId: 'mat_paper_card',
        paintable: true,
        defaultColorId: 'col_cream',
        snapTransform: { position: [0.46, 1.15, -0.25], rotation: [0, 0, 0] },
        prerequisites: ['part_roof']
      },
      {
        id: 'part_shopfront',
        name: '외부 책 진열대·차양',
        meshKey: 'bookshop_shopfront',
        role: 'shopfront',
        quantity: 2,
        compatibleMaterialIds: [
          'mat_wood_balsa',
          'mat_fabric_linen',
          'mat_paper_kraft'
        ],
        defaultMaterialId: 'mat_wood_balsa',
        paintable: true,
        defaultColorId: 'col_terracotta',
        snapTransform: { position: [0, 0.35, 0.68], rotation: [0, 0, 0] },
        prerequisites: ['part_trim']
      }
    ]
  }
];

export const BLUEPRINTS_BY_ID: Record<string, BlueprintDef> = Object.fromEntries(
  P0_BLUEPRINTS.map((bp) => [bp.id, bp])
);
