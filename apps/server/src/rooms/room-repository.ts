export interface RoomSchedule {
  startsAt: string;
  durationMin: number;
  timezone: string;
}

export interface RoomRecord {
  code: string;
  title: string;
  createdAt: string;
  hostKeyHash: string;
  /** Anfitrião atual (null até o criador entrar pela primeira vez). */
  hostIdentity: string | null;
  /** Próximo agendamento ativo, se houver. */
  schedule: RoomSchedule | null;
}

export interface CreateRoomInput {
  code: string;
  title: string;
  hostKeyHash: string;
  schedule: RoomSchedule | null;
}

export interface RoomRepository {
  create(input: CreateRoomInput): Promise<RoomRecord>;
  findByCode(code: string): Promise<RoomRecord | null>;
  /**
   * Grava o anfitrião (quem criou a sala) de forma atômica. false = já havia anfitrião.
   * É definitivo: não existe transferência.
   */
  claimHost(code: string, identity: string): Promise<boolean>;
}

/** Repositório em memória — padrão em desenvolvimento (sem DATABASE_URL). */
export class InMemoryRoomRepository implements RoomRepository {
  private rooms = new Map<string, RoomRecord>();

  async create(input: CreateRoomInput): Promise<RoomRecord> {
    if (this.rooms.has(input.code)) throw new Error(`código duplicado: ${input.code}`);
    const record: RoomRecord = { ...input, createdAt: new Date().toISOString(), hostIdentity: null };
    this.rooms.set(input.code, record);
    return { ...record };
  }

  async findByCode(code: string): Promise<RoomRecord | null> {
    const record = this.rooms.get(code);
    return record ? { ...record } : null;
  }

  async claimHost(code: string, identity: string): Promise<boolean> {
    const record = this.rooms.get(code);
    if (!record || record.hostIdentity) return false;
    record.hostIdentity = identity;
    return true;
  }
}
