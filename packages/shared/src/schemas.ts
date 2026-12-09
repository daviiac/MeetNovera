/**
 * Validação de entrada (Zod). O servidor valida TODO payload recebido.
 */
import { z } from 'zod';
import { BOARD_TOOLS } from './board';
import { MAX_POINTS_PER_BATCH, MAX_STROKE_SIZE } from './constants';
import { FEED_IMAGE_NAME } from './feed';

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const coord = z.number().finite();
const isoDateTime = z.string().datetime({ offset: true });

export const strokeStyleSchema = z.object({
  tool: z.enum(BOARD_TOOLS),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  size: z.number().finite().min(1).max(MAX_STROKE_SIZE),
});

export const boardBeginSchema = z.object({
  id,
  style: strokeStyleSchema,
  point: z.tuple([coord, coord]),
});

export const boardExtendSchema = z.object({
  id,
  points: z
    .array(coord)
    .min(2)
    .max(MAX_POINTS_PER_BATCH * 2)
    .refine((pts) => pts.length % 2 === 0, 'pontos devem vir em pares x,y'),
});

export const strokeIdSchema = z.object({ id });
export const targetSchema = z.object({ participantId: id });
export const boardAccessSchema = z.object({ participantId: id, access: z.enum(['granted', 'revoked']) });
export const openAllSchema = z.object({ open: z.boolean() });
export const stageSchema = z.object({ mode: z.enum(['videos', 'board']) });
export const mediaStateSchema = z.object({ mic: z.boolean(), cam: z.boolean() });

// ---- Sinalização de voz e vídeo (os parâmetros WebRTC são validados pelo próprio SFU) ----
const mediaId = z.string().min(1).max(64);
const mediaParams = z.record(z.unknown());

export const mediaTransportSchema = z.object({ direction: z.enum(['send', 'recv']) });
export const mediaConnectSchema = z.object({ transportId: mediaId, dtlsParameters: mediaParams });
export const mediaProduceSchema = z
  .object({
    transportId: mediaId,
    kind: z.enum(['audio', 'video']),
    source: z.enum(['mic', 'camera']),
    rtpParameters: mediaParams,
  })
  .refine((p) => (p.source === 'mic') === (p.kind === 'audio'), 'Tipo de mídia não combina com a origem.');
export const mediaProducerSchema = z.object({ producerId: mediaId });
export const mediaProducerPauseSchema = z.object({ producerId: mediaId, paused: z.boolean() });
export const mediaReadySchema = z.object({ rtpCapabilities: mediaParams });
export const mediaConsumerPrefsSchema = z.object({
  consumerId: mediaId,
  paused: z.boolean(),
  spatialLayer: z.number().int().min(0).max(2).optional(),
});
/** Bloquear/liberar a câmera ou o microfone de uma pessoa... */
export const blockSchema = z.object({ participantId: id, blocked: z.boolean() });
/** ...ou da turma toda. */
export const blockAllSchema = z.object({ blocked: z.boolean() });

// ---- HTTP ----

export const createRoomSchema = z
  .object({
    title: z.string().trim().max(80).optional(),
    scheduledFor: isoDateTime.optional(),
    durationMin: z.number().int().min(15).max(480).optional(),
    timezone: z.string().max(64).optional(),
  })
  .strict();

export const joinRoomSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    clientId: z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/),
    hostKey: z.string().max(128).optional(),
  })
  .strict();

const httpUrl = z
  .string()
  .url()
  .max(2048)
  .refine((u) => /^https?:\/\//i.test(u), 'apenas links http(s)');

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export const feedItemSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(['event', 'announcement', 'news']),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(280).optional(),
  url: httpUrl,
  image: z
    .string()
    .max(500)
    .refine(
      (v) => FEED_IMAGE_NAME.test(v) || isHttpsUrl(v),
      'arte: nome do arquivo (png, jpg ou webp) ou endereço https da imagem',
    )
    .optional(),
  publishedAt: isoDateTime,
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
  expiresAt: isoDateTime.optional(),
  priority: z.number().int().default(0),
});

export const feedSchema = z.object({ items: z.array(feedItemSchema).max(200) });
