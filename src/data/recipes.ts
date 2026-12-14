import type { RecipeDef } from '../domain/types.ts';

/**
 * P2 재료 가공 레시피 (Lv.3 전문 공방 해금 후 사용 가능, 수치는 TEST/TBD)
 */
export const P2_RECIPES: readonly RecipeDef[] = [
  {
    id: 'rec_emboss_paper',
    name: '카드지 엠보싱 가공',
    description: '카드지 2장을 압착해 벽돌·석재 질감이 살아 있는 엠보싱지 1장을 만듭니다.',
    inputs: [{ materialId: 'mat_paper_card', quantity: 2 }],
    outputMaterialId: 'mat_paper_embossed',
    outputQuantity: 1,
    requiredWorkshopLevel: 3
  },
  {
    id: 'rec_craft_corrugated',
    name: '크라프트지 골판지 가공',
    description: '크라프트지 2장을 겹쳐 가공해 튼튼한 골판지 2장을 만듭니다.',
    inputs: [{ materialId: 'mat_paper_kraft', quantity: 2 }],
    outputMaterialId: 'mat_paper_corrugated',
    outputQuantity: 2,
    requiredWorkshopLevel: 3
  }
];

export const RECIPES_BY_ID: Record<string, RecipeDef> = Object.fromEntries(
  P2_RECIPES.map((r) => [r.id, r])
);
