export const BOARD_TOOLS = ['pen', 'highlighter', 'eraser'] as const;
export type BoardTool = (typeof BOARD_TOOLS)[number];

export interface StrokeStyle {
  tool: BoardTool;
  /** #RRGGBB */
  color: string;
  /** Espessura em unidades lógicas do quadro. */
  size: number;
}

export interface Stroke extends StrokeStyle {
  id: string;
  authorId: string;
  /** Pontos achatados: [x0, y0, x1, y1, ...] em coordenadas lógicas. */
  points: number[];
  done: boolean;
}

export interface BoardSnapshot {
  /** Traços concluídos em ordem de conclusão, seguidos dos em andamento. */
  strokes: Stroke[];
}

/** Paleta de tintas do quadro (fundo claro). A primeira é a tinta Novera. */
export const BOARD_COLORS = [
  { id: 'ink', label: 'Tinta Novera', value: '#1d0a37' },
  { id: 'violet', label: 'Violeta', value: '#6d40c8' },
  { id: 'blue', label: 'Azul', value: '#1f6fd6' },
  { id: 'green', label: 'Verde', value: '#138a5a' },
  { id: 'yellow', label: 'Amarelo', value: '#f2bf17' },
  { id: 'orange', label: 'Laranja', value: '#e2730f' },
  { id: 'red', label: 'Vermelho', value: '#d23a43' },
] as const;

/** Espessuras (fina, média, grossa) por ferramenta, em unidades lógicas. */
export const BOARD_SIZES: Record<BoardTool, readonly [number, number, number]> = {
  pen: [3, 6, 12],
  highlighter: [16, 28, 44],
  eraser: [20, 40, 80],
};

export const HIGHLIGHTER_ALPHA = 0.32;
