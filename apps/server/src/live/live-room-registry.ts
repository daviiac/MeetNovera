import type { RoomRecord } from '../rooms/room-repository';
import type { LiveRoom } from './live-room';

/**
 * Salas vivas neste processo. Em produção, o balanceador direciona todas as
 * conexões de uma sala para o mesmo nó (hash do código), então o estado vivo
 * de cada sala existe em um único lugar.
 */
export class LiveRoomRegistry {
  private readonly rooms = new Map<string, LiveRoom>();

  constructor(
    private readonly create: (record: RoomRecord) => LiveRoom,
    private readonly idleMs = 30 * 60_000,
  ) {}

  get(code: string): LiveRoom | undefined {
    return this.rooms.get(code);
  }

  ensure(record: RoomRecord): LiveRoom {
    let room = this.rooms.get(record.code);
    if (!room) {
      room = this.create(record);
      this.rooms.set(record.code, room);
    }
    return room;
  }

  /** Descarta salas vazias há mais de `idleMs`. */
  sweep(now = Date.now()): void {
    for (const [code, room] of this.rooms) {
      if (room.emptySince !== null && now - room.emptySince > this.idleMs) this.rooms.delete(code);
    }
  }

  startSweeper(intervalMs = 60_000): ReturnType<typeof setInterval> {
    const timer = setInterval(() => this.sweep(), intervalMs);
    timer.unref?.();
    return timer;
  }
}
