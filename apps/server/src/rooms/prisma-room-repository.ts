import { PrismaClient, type Room, type Schedule } from '@prisma/client';
import type { CreateRoomInput, RoomRecord, RoomRepository } from './room-repository';

type RoomWithSchedule = Room & { schedules: Schedule[] };

function toRecord(room: RoomWithSchedule): RoomRecord {
  const next = room.schedules[0];
  return {
    code: room.code,
    title: room.title,
    createdAt: room.createdAt.toISOString(),
    hostKeyHash: room.hostKeyHash,
    hostIdentity: room.hostIdentity,
    schedule: next
      ? { startsAt: next.startsAt.toISOString(), durationMin: next.durationMin, timezone: next.timezone }
      : null,
  };
}

/** Repositório PostgreSQL (ativado quando DATABASE_URL está definido). */
export class PrismaRoomRepository implements RoomRepository {
  constructor(private readonly db: PrismaClient = new PrismaClient()) {}

  private readonly withNextSchedule = {
    schedules: {
      where: { canceledAt: null },
      orderBy: { startsAt: 'asc' as const },
      take: 1,
    },
  };

  async create(input: CreateRoomInput): Promise<RoomRecord> {
    const room = await this.db.room.create({
      data: {
        code: input.code,
        title: input.title,
        hostKeyHash: input.hostKeyHash,
        schedules: input.schedule
          ? {
              create: {
                startsAt: new Date(input.schedule.startsAt),
                durationMin: input.schedule.durationMin,
                timezone: input.schedule.timezone,
              },
            }
          : undefined,
      },
      include: this.withNextSchedule,
    });
    return toRecord(room);
  }

  async findByCode(code: string): Promise<RoomRecord | null> {
    const room = await this.db.room.findUnique({ where: { code }, include: this.withNextSchedule });
    return room ? toRecord(room) : null;
  }

  async claimHost(code: string, identity: string): Promise<boolean> {
    const { count } = await this.db.room.updateMany({
      where: { code, hostIdentity: null },
      data: { hostIdentity: identity },
    });
    return count === 1;
  }
}
