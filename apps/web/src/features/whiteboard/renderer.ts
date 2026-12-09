import { HIGHLIGHTER_ALPHA, type Stroke } from '@novera/shared';

/**
 * Desenha um traço com suavização por curvas quadráticas entre pontos médios.
 * `scale` converte coordenadas lógicas (1600×900) em pixels do canvas.
 * Borracha = `destination-out` (apaga a tinta e revela o fundo do quadro).
 */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, scale: number): void {
  const pts = stroke.points;
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.size * scale;
  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = ctx.fillStyle = '#000';
  } else {
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    // Um único path por traço: a transparência não se acumula nas sobreposições.
    if (stroke.tool === 'highlighter') ctx.globalAlpha = HIGHLIGHTER_ALPHA;
  }

  if (pts.length === 2) {
    ctx.beginPath();
    ctx.arc(pts[0] * scale, pts[1] * scale, (stroke.size * scale) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0] * scale, pts[1] * scale);
  for (let i = 2; i < pts.length - 2; i += 2) {
    const mx = ((pts[i] + pts[i + 2]) / 2) * scale;
    const my = ((pts[i + 1] + pts[i + 3]) / 2) * scale;
    ctx.quadraticCurveTo(pts[i] * scale, pts[i + 1] * scale, mx, my);
  }
  ctx.lineTo(pts[pts.length - 2] * scale, pts[pts.length - 1] * scale);
  ctx.stroke();
  ctx.restore();
}

/** Etiqueta com o nome de quem está escrevendo, na ponta do traço. */
export function drawNameTag(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, dpr: number): void {
  const fontSize = 12 * dpr;
  ctx.save();
  ctx.font = `600 ${fontSize}px "Inter Variable", system-ui, sans-serif`;
  const padX = 7 * dpr;
  const h = 20 * dpr;
  const w = ctx.measureText(name).width + padX * 2;
  const left = x + 10 * dpr;
  const top = y - h - 6 * dpr;
  ctx.fillStyle = 'rgba(87, 40, 165, 0.92)';
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 6 * dpr);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, left + padX, top + h / 2 + 0.5 * dpr);
  ctx.restore();
}
