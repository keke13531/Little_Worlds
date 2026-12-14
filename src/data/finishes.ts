import type { FinishOptionDef } from '../domain/types.ts';

/**
 * P0 선택적 마감 옵션 (생략 가능, 1종 장식 후보)
 */
export const P0_FINISH_OPTIONS: readonly FinishOptionDef[] = [
  {
    id: 'fin_window_box',
    name: '작은 창문 화분',
    description: '전면 큰 창문 아래에 작은 발사목 화분 상자와 풀잎 장식을 부착합니다.',
    requiredMaterialId: 'mat_wood_balsa',
    requiredQuantity: 1
  }
];

export const FINISH_OPTIONS_BY_ID: Record<string, FinishOptionDef> =
  Object.fromEntries(P0_FINISH_OPTIONS.map((opt) => [opt.id, opt]));
