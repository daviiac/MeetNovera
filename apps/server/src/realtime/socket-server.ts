import type { Server, Socket } from 'socket.io';
import type { ZodType } from 'zod';
import {
  blockAllSchema,
  blockSchema,
  boardAccessSchema,
  boardBeginSchema,
  boardExtendSchema,
  mediaConnectSchema,
  mediaConsumerPrefsSchema,
  mediaProduceSchema,
  mediaProducerPauseSchema,
  mediaProducerSchema,
  mediaReadySchema,
  mediaStateSchema,
  mediaTransportSchema,
  openAllSchema,
  stageSchema,
  strokeIdSchema,
  targetSchema,
  type Ack,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@novera/shared';
import type { SessionClaims, SessionTokens } from '../auth/session-tokens';
import type { MediaGateway, MediaPeer } from '../media/media-gateway';
import type { LiveRoomRegistry } from '../live/live-room-registry';
import type { RoomBroadcaster } from '../live/live-room';
import { RoomError } from '../live/room-error';
import { TokenBucket } from './rate-limit';

export type IoServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SessionClaims>;
type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SessionClaims>;
type Log = (message: string, error?: unknown) => void;

const roomChannel = (code: string) => `room:${code}`;
const personChannel = (code: string, id: string) => `person:${code}:${id}`;

type LooseEmitter = { emit: (event: string, ...args: unknown[]) => boolean };
const loose = (target: unknown) => target as LooseEmitter;

export function createBroadcaster(io: IoServer, code: string): RoomBroadcaster {
  return {
    toRoom: (event, ...args) => loose(io.to(roomChannel(code))).emit(event, ...args),
    toRoomExcept: (exceptId, event, ...args) =>
      loose(io.to(roomChannel(code)).except(personChannel(code, exceptId))).emit(event, ...args),
    toParticipant: (id, event, ...args) => loose(io.to(personChannel(code, id))).emit(event, ...args),
  };
}

function parse<T>(schema: ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) throw new RoomError('INVALID', 'Dados inválidos.');
  return result.data;
}

export function attachRealtime(
  io: IoServer,
  deps: { registry: LiveRoomRegistry; tokens: SessionTokens; media: MediaGateway; log: Log },
): void {
  /** Conexão vigente por identidade: nova aba substitui a anterior. */
  const active = new Map<string, IoSocket>();

  io.use(async (socket, next) => {
    try {
      const token: unknown = socket.handshake.auth?.token;
      if (typeof token !== 'string') throw new Error('sem token');
      const claims = await deps.tokens.verify(token);
      if (!deps.registry.get(claims.room)) throw new Error('sala não está ativa');
      socket.data = claims;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: IoSocket) => {
    const { identity, room: code, name } = socket.data;
    const room = deps.registry.get(code);
    if (!room) {
      socket.disconnect(true);
      return;
    }

    const key = `${code}:${identity}`;
    const previous = active.get(key);
    active.set(key, socket);
    if (previous && previous.id !== socket.id) {
      previous.emit('session:replaced');
      previous.disconnect(true);
    }

    try {
      room.connect(identity, name);
    } catch (err) {
      active.delete(key);
      socket.emit('notice', { tone: 'danger', message: err instanceof Error ? err.message : 'Não foi possível entrar.' });
      socket.disconnect(true);
      return;
    }

    void socket.join([roomChannel(code), personChannel(code, identity)]);
    socket.emit('room:snapshot', room.snapshot(identity));

    const boardBucket = new TokenBucket(90, 60);
    const actionBucket = new TokenBucket(20, 8);

    /** Ação com confirmação: valida, limita taxa e converte erros em ack. */
    const act = (bucket: TokenBucket, ack: unknown, fn: () => void) => {
      const reply = typeof ack === 'function' ? (ack as Ack) : undefined;
      try {
        if (!bucket.take()) throw new RoomError('RATE_LIMITED', 'Muitas ações seguidas. Aguarde um instante.');
        fn();
        reply?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomError) {
          reply?.({ ok: false, error: err.code, message: err.message });
        } else {
          deps.log(`erro ao processar evento na sala ${code}`, err);
          reply?.({ ok: false, error: 'INVALID', message: 'Erro inesperado.' });
        }
      }
    };
    /** Evento de alta frequência sem confirmação (erros são descartados). */
    const quiet = (bucket: TokenBucket, fn: () => void) => {
      try {
        if (bucket.take()) fn();
      } catch (err) {
        if (!(err instanceof RoomError)) deps.log(`erro silencioso na sala ${code}`, err);
      }
    };

    socket.on('media:state', (p) => quiet(actionBucket, () => room.setMediaState(identity, parse(mediaStateSchema, p))));

    // ---- Voz e vídeo: sinalização do SFU neste mesmo canal ----
    let mediaPeer: Promise<MediaPeer> | null = null;
    if (deps.media.enabled) {
      const mediaBucket = new TokenBucket(60, 15);
      const prefsBucket = new TokenBucket(120, 40);
      const peer = () =>
        (mediaPeer ??= deps.media.join(code, identity, (event, payload) => loose(socket).emit(event, payload)));

      /** Pedido de mídia com resposta: valida, limita taxa e converte erros em ack. */
      const ask = <R extends object>(ack: unknown, fn: () => Promise<R>) => {
        const reply = typeof ack === 'function' ? (ack as (result: unknown) => void) : undefined;
        if (!mediaBucket.take()) {
          reply?.({ ok: false, error: 'RATE_LIMITED', message: 'Muitas ações seguidas. Aguarde um instante.' });
          return;
        }
        fn().then(
          (result) => reply?.({ ok: true, ...result }),
          (err: unknown) => {
            if (err instanceof RoomError) return reply?.({ ok: false, error: err.code, message: err.message });
            deps.log(`mídia: pedido recusado na sala ${code}`, err);
            reply?.({ ok: false, error: 'INVALID', message: 'Não foi possível concluir a ação de mídia.' });
          },
        );
      };

      socket.on('media:capabilities', (ack) => ask(ack, async () => ({ rtpCapabilities: (await peer()).capabilities() })));
      socket.on('media:transport', (p, ack) =>
        ask(ack, async () => ({ transport: await (await peer()).createTransport(parse(mediaTransportSchema, p).direction) })),
      );
      socket.on('media:connect', (p, ack) =>
        ask(ack, async () => {
          const { transportId, dtlsParameters } = parse(mediaConnectSchema, p);
          await (await peer()).connectTransport(transportId, dtlsParameters);
          return {};
        }),
      );
      socket.on('media:produce', (p, ack) =>
        ask(ack, async () => ({ producerId: await (await peer()).produce(parse(mediaProduceSchema, p)) })),
      );
      socket.on('media:producer-pause', (p, ack) =>
        ask(ack, async () => {
          const { producerId, paused } = parse(mediaProducerPauseSchema, p);
          await (await peer()).pauseProducer(producerId, paused);
          return {};
        }),
      );
      socket.on('media:producer-close', (p, ack) =>
        ask(ack, async () => {
          (await peer()).closeProducer(parse(mediaProducerSchema, p).producerId);
          return {};
        }),
      );
      socket.on('media:ready', (p, ack) =>
        ask(ack, async () => {
          await (await peer()).ready(parse(mediaReadySchema, p).rtpCapabilities);
          return {};
        }),
      );
      socket.on('media:consumer-prefs', (p) => {
        if (!prefsBucket.take()) return;
        try {
          const { consumerId, paused, spatialLayer } = parse(mediaConsumerPrefsSchema, p);
          void mediaPeer?.then((m) => m.setConsumerPrefs(consumerId, paused, spatialLayer)).catch(() => undefined);
        } catch {
          /* dados inválidos: descartados */
        }
      });
    }

    socket.on('hand:raise', (ack) => act(actionBucket, ack, () => room.raiseHand(identity)));
    socket.on('hand:lower', (ack) => act(actionBucket, ack, () => room.lowerHand(identity)));
    socket.on('hand:call', (p, ack) =>
      act(actionBucket, ack, () => room.callHand(identity, parse(targetSchema, p).participantId)),
    );
    socket.on('hand:dismiss', (p, ack) =>
      act(actionBucket, ack, () => room.dismissHand(identity, parse(targetSchema, p).participantId)),
    );
    socket.on('hand:lower-all', (ack) => act(actionBucket, ack, () => room.lowerAllHands(identity)));

    socket.on('board:begin', (p, ack) => act(boardBucket, ack, () => room.beginStroke(identity, parse(boardBeginSchema, p))));
    socket.on('board:extend', (p) => quiet(boardBucket, () => room.extendStroke(identity, parse(boardExtendSchema, p))));
    socket.on('board:end', (p) => quiet(boardBucket, () => room.endStroke(identity, parse(strokeIdSchema, p).id)));
    socket.on('board:remove', (p, ack) => act(boardBucket, ack, () => room.removeStroke(identity, parse(strokeIdSchema, p).id)));
    socket.on('board:clear', (ack) => act(actionBucket, ack, () => room.clearBoard(identity)));
    socket.on('board:access', (p, ack) =>
      act(actionBucket, ack, () => {
        const { participantId, access } = parse(boardAccessSchema, p);
        room.setBoardAccess(identity, participantId, access);
      }),
    );
    socket.on('board:open-all', (p, ack) =>
      act(actionBucket, ack, () => room.setBoardOpenToAll(identity, parse(openAllSchema, p).open)),
    );

    socket.on('stage:set', (p, ack) => act(actionBucket, ack, () => room.setStage(identity, parse(stageSchema, p).mode)));

    socket.on('mod:mute-all', (ack) => act(actionBucket, ack, () => room.muteAll(identity)));
    socket.on('mod:mute', (p, ack) => act(actionBucket, ack, () => room.mute(identity, parse(targetSchema, p).participantId)));
    socket.on('mod:video-block', (p, ack) =>
      act(actionBucket, ack, () => {
        const { participantId, blocked } = parse(blockSchema, p);
        room.setVideoBlocked(identity, participantId, blocked);
      }),
    );
    socket.on('mod:video-block-all', (p, ack) =>
      act(actionBucket, ack, () => room.setCamerasLocked(identity, parse(blockAllSchema, p).blocked)),
    );
    socket.on('mod:mic-block', (p, ack) =>
      act(actionBucket, ack, () => {
        const { participantId, blocked } = parse(blockSchema, p);
        room.setMicBlocked(identity, participantId, blocked);
      }),
    );
    socket.on('mod:mic-block-all', (p, ack) =>
      act(actionBucket, ack, () => room.setMicsLocked(identity, parse(blockAllSchema, p).blocked)),
    );

    socket.on('disconnect', () => {
      // A sessão de mídia pertence a esta conexão: fecha mesmo se outra aba assumiu.
      void mediaPeer?.then((m) => m.close()).catch(() => undefined);
      if (active.get(key) !== socket) return; // substituída por outra aba
      active.delete(key);
      room.disconnect(identity);
    });
  });
}
