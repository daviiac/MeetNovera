export interface GridLayout {
  cols: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
}

/** Melhor grade para `count` tiles 16:9 numa área W×H (maximiza o tamanho do tile). */
export function bestGrid(count: number, width: number, height: number, gap = 10, aspect = 16 / 9): GridLayout {
  const n = Math.max(1, count);
  let best: GridLayout = { cols: 1, rows: n, tileWidth: 0, tileHeight: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const maxW = (width - gap * (cols - 1)) / cols;
    const maxH = (height - gap * (rows - 1)) / rows;
    const tileWidth = Math.min(maxW, maxH * aspect);
    if (tileWidth > best.tileWidth) best = { cols, rows, tileWidth, tileHeight: tileWidth / aspect };
  }
  return { ...best, tileWidth: Math.floor(best.tileWidth), tileHeight: Math.floor(best.tileHeight) };
}

/**
 * Quantos tiles cabem por página mantendo largura mínima legível.
 * Paginar é o que mantém a turma inteira viável: tiles fora da página não
 * são renderizados e, com adaptive stream, não consomem banda.
 */
export function pageCapacity(width: number, height: number, { minTileWidth = 200, max = 25, gap = 10 } = {}): number {
  let capacity = 1;
  for (let n = 1; n <= max; n++) {
    if (bestGrid(n, width, height, gap).tileWidth >= minTileWidth) capacity = n;
    else break;
  }
  return capacity;
}
