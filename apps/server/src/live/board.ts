import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_POINTS_PER_STROKE,
  MAX_STROKES,
  type BoardSnapshot,
  type Stroke,
  type StrokeStyle,
} from '@novera/shared';
import { RoomError } from './room-error';

const clampX = (x: number) => Math.min(BOARD_WIDTH, Math.max(0, Math.round(x * 10) / 10));
const clampY = (y: number) => Math.min(BOARD_HEIGHT, Math.max(0, Math.round(y * 10) / 10));

/**
 * Log autoritativo do quadro. Ordem canônica = ordem de conclusão dos traços;
 * traços em andamento ficam "por cima" até serem concluídos.
 */
export class Board {
  private strokes = new Map<string, Stroke>();
  private committed: string[] = [];

  get size(): number {
    return this.strokes.size;
  }

  get(id: string): Stroke | undefined {
    return this.strokes.get(id);
  }

  begin(id: string, authorId: string, style: StrokeStyle, point: [number, number]): Stroke {
    if (this.strokes.has(id)) throw new RoomError('INVALID', 'traço duplicado');
    if (this.strokes.size >= MAX_STROKES) throw new RoomError('LIMIT_REACHED', 'Quadro cheio: limpe-o para continuar.');
    const stroke: Stroke = { id, authorId, ...style, points: [clampX(point[0]), clampY(point[1])], done: false };
    this.strokes.set(id, stroke);
    return stroke;
  }

  /** Acrescenta pontos (normalizados e limitados). Retorna os aceitos. */
  extend(id: string, points: number[]): number[] {
    const stroke = this.strokes.get(id);
    if (!stroke || stroke.done) return [];
    const room = MAX_POINTS_PER_STROKE * 2 - stroke.points.length;
    if (room <= 0) return [];
    const accepted: number[] = [];
    for (let i = 0; i + 1 < points.length && accepted.length < room; i += 2) {
      accepted.push(clampX(points[i]), clampY(points[i + 1]));
    }
    stroke.points.push(...accepted);
    return accepted;
  }

  end(id: string): boolean {
    const stroke = this.strokes.get(id);
    if (!stroke || stroke.done) return false;
    stroke.done = true;
    this.committed.push(id);
    return true;
  }

  remove(id: string): boolean {
    if (!this.strokes.delete(id)) return false;
    this.committed = this.committed.filter((s) => s !== id);
    return true;
  }

  clear(): void {
    this.strokes.clear();
    this.committed = [];
  }

  /** Encerra os traços em andamento de um autor (revogação, queda). */
  endAllBy(authorId: string): string[] {
    const ended: string[] = [];
    for (const stroke of this.strokes.values()) {
      if (stroke.authorId === authorId && !stroke.done && this.end(stroke.id)) ended.push(stroke.id);
    }
    return ended;
  }

  snapshot(): BoardSnapshot {
    const done = this.committed.map((id) => this.strokes.get(id)!);
    const live = [...this.strokes.values()].filter((s) => !s.done);
    return { strokes: [...done, ...live].map((s) => ({ ...s, points: [...s.points] })) };
  }
}
