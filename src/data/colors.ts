import type { ColorDef } from '../domain/types.ts';

export const P0_COLORS: readonly ColorDef[] = [
  {
    id: 'col_cream',
    name: '크림',
    hex: '#E8DCC5',
    materialId: 'mat_paint_cream'
  },
  {
    id: 'col_terracotta',
    name: '테라코타',
    hex: '#C48D79',
    materialId: 'mat_paint_terracotta'
  },
  {
    id: 'col_sage',
    name: '세이지 그린',
    hex: '#91A18A',
    materialId: 'mat_paint_sage'
  },
  {
    id: 'col_dusty_blue',
    name: '더스티 블루',
    hex: '#8CABB5',
    materialId: 'mat_paint_dusty_blue'
  }
];

export const COLORS_BY_ID: Record<string, ColorDef> = Object.fromEntries(
  P0_COLORS.map((col) => [col.id, col])
);
