import type { Stroke } from '@novera/shared';

export type BoardChange =
  /** Redesenho completo (carga, remoção, limpeza). */
  | { type: 'reset' }
  /** Traço em andamento mudou: só o quadro de exibição. */
  | { type: 'live' }
  /** Traço concluído: desenhar de forma incremental no bitmap consolidado. */
  | { type: 'commit'; stroke: Stroke };

/**
 * Modelo do quadro no cliente, propositalmente FORA do React: centenas de
 * pontos por segundo não podem disparar re-render. O canvas se inscreve aqui.
 * Ordem canônica = ordem de conclusão (igual ao servidor).
 */
export class BoardModel {
  private strokes = new Map<string, Stroke>();
  private order: string[] = [];
  private listeners = new Set<(change: BoardChange) => void>();

  subscribe(listener: (change: BoardChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: BoardChange) {
    this.listeners.forEach((l) => l(change));
  }

  load(strokes: Stroke[]): void {
    this.strokes = new Map(strokes.map((s) => [s.id, { ...s, points: [...s.points] }]));
    this.order = strokes.filter((s) => s.done).map((s) => s.id);
    this.emit({ type: 'reset' });
  }

  has(id: string): boolean {
    return this.strokes.has(id);
  }

  begin(stroke: Stroke): void {
    if (this.strokes.has(stroke.id)) return;
    this.strokes.set(stroke.id, stroke);
    this.emit({ type: 'live' });
  }

  extend(id: string, points: number[]): void {
    const stroke = this.strokes.get(id);
    if (!stroke || stroke.done) return;
    for (let i = 0; i < points.length; i++) stroke.points.push(points[i]);
    this.emit({ type: 'live' });
  }

  end(id: string): void {
    const stroke = this.strokes.get(id);
    if (!stroke || stroke.done) return;
    stroke.done = true;
    this.order.push(id);
    this.emit({ type: 'commit', stroke });
  }

  remove(id: string): void {
    if (!this.strokes.delete(id)) return;
    this.order = this.order.filter((s) => s !== id);
    this.emit({ type: 'reset' });
  }

  clear(): void {
    this.strokes.clear();
    this.order = [];
    this.emit({ type: 'reset' });
  }

  committed(): Stroke[] {
    return this.order.map((id) => this.strokes.get(id)!);
  }

  inProgress(): Stroke[] {
    const live: Stroke[] = [];
    for (const s of this.strokes.values()) if (!s.done) live.push(s);
    return live;
  }
}
