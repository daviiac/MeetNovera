import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  createRoomSchema,
  generateRoomCode,
  joinRoomSchema,
  normalizeRoomCode,
  type ApiError,
  type CreateRoomResponse,
  type JoinRoomResponse,
  type RoomInfoResponse,
} from '@novera/shared';
import type { AppConfig } from '../config';
import { deriveIdentity, generateHostKey, hashHostKey, hostKeyMatches } from '../auth/identity';
import type { SessionTokens } from '../auth/session-tokens';
import type { LiveRoomRegistry } from '../live/live-room-registry';
import type { MediaGateway } from '../media/media-gateway';
import type { RoomRecord, RoomRepository, RoomSchedule } from './room-repository';

interface Deps {
  config: AppConfig;
  repo: RoomRepository;
  registry: LiveRoomRegistry;
  tokens: SessionTokens;
  media: MediaGateway;
  log: (message: string, error?: unknown) => void;
}

type CodeParams = { Params: { code: string } };

const DEFAULT_TITLE = 'Aula Novera';

function fail(reply: FastifyReply, status: number, error: ApiError['error'], message: string) {
  return reply.code(status).send({ error, message } satisfies ApiError);
}

export function registerRoomRoutes(app: FastifyInstance, deps: Deps): void {
  const { config, repo, registry, tokens, media } = deps;

  async function createWithUniqueCode(title: string, hostKeyHash: string, schedule: RoomSchedule | null): Promise<RoomRecord> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode(randomInt);
      if (await repo.findByCode(code)) continue;
      return repo.create({ code, title, hostKeyHash, schedule });
    }
    throw new Error('não foi possível gerar um código de sala único');
  }

  /** Criar sala imediata ou agendada. */
  app.post('/api/rooms', async (req, reply) => {
    const parsed = createRoomSchema.safeParse(req.body ?? {});
    if (!parsed.success) return fail(reply, 400, 'INVALID', 'Dados da sala inválidos.');
    const { title, scheduledFor, durationMin, timezone } = parsed.data;

    if (scheduledFor && Date.parse(scheduledFor) < Date.now() - 5 * 60_000) {
      return fail(reply, 400, 'INVALID', 'O horário agendado já passou.');
    }

    const schedule: RoomSchedule | null = scheduledFor
      ? {
          startsAt: new Date(scheduledFor).toISOString(),
          durationMin: durationMin ?? 60,
          timezone: timezone ?? 'America/Sao_Paulo',
        }
      : null;

    const hostKey = generateHostKey();
    const record = await createWithUniqueCode(title || DEFAULT_TITLE, hashHostKey(hostKey), schedule);

    reply.code(201);
    return {
      code: record.code,
      title: record.title,
      hostKey,
      scheduledFor: schedule?.startsAt ?? null,
      durationMin: schedule?.durationMin ?? null,
      timezone: schedule?.timezone ?? null,
    } satisfies CreateRoomResponse;
  });

  /** Informações públicas da sala (antessala). */
  app.get<CodeParams>('/api/rooms/:code', async (req, reply) => {
    const code = normalizeRoomCode(req.params.code);
    const record = code ? await repo.findByCode(code) : null;
    if (!record) return fail(reply, 404, 'NOT_FOUND', 'Sala não encontrada. Confira o código.');
    return {
      code: record.code,
      title: record.title,
      createdAt: record.createdAt,
      scheduledFor: record.schedule?.startsAt ?? null,
      durationMin: record.schedule?.durationMin ?? null,
      timezone: record.schedule?.timezone ?? null,
      participantCount: registry.get(record.code)?.connectedCount ?? 0,
      capacity: config.maxParticipants,
    } satisfies RoomInfoResponse;
  });

  /** Entrar: resolve identidade, papel inicial e emite o token de sessão. */
  app.post<CodeParams>('/api/rooms/:code/join', async (req, reply) => {
    const code = normalizeRoomCode(req.params.code);
    const record = code ? await repo.findByCode(code) : null;
    if (!record) return fail(reply, 404, 'NOT_FOUND', 'Sala não encontrada. Confira o código.');

    const parsed = joinRoomSchema.safeParse(req.body ?? {});
    if (!parsed.success) return fail(reply, 400, 'INVALID', 'Informe um nome de até 40 caracteres.');
    const { name, clientId, hostKey } = parsed.data;

    const identity = deriveIdentity(config.sessionSecret, record.code, clientId);
    const live = registry.ensure(record);

    // Chave de uso único: o primeiro a apresentá-la vira o anfitrião.
    if (hostKey && !record.hostIdentity && hostKeyMatches(hostKey, record.hostKeyHash)) {
      if (await repo.claimHost(record.code, identity)) live.assignInitialHost(identity);
    }

    if (!live.canAdmit(identity)) {
      return fail(reply, 409, 'ROOM_FULL', `Esta sala atingiu o limite de ${config.maxParticipants} participantes.`);
    }

    const sessionToken = await tokens.sign({ identity, room: record.code, name });
    return {
      sessionToken,
      participantId: identity,
      media: media.enabled ? { kind: 'sfu' } : null,
    } satisfies JoinRoomResponse;
  });
}
