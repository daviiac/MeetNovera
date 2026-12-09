/**
 * Contrato do canal de aplicação (Socket.IO) e das respostas HTTP.
 * Cliente e servidor importam estes tipos — divergência vira erro de compilação.
 */
import type { BoardSnapshot, StrokeStyle } from './board';
import type { BoardAccess } from './permissions';

export type StageMode = 'videos' | 'board';

export interface ParticipantState {
  /** Id público na sala (estável entre reconexões). */
  id: string;
  name: string;
  joinedAt: number;
  connected: boolean;
  /** Estado de publicação informado pelo próprio cliente. */
  mic: boolean;
  cam: boolean;
  /** Câmera bloqueada pelo anfitrião (só ele libera). */
  videoBlocked: boolean;
  /** Microfone bloqueado pelo anfitrião (só ele libera). */
  micBlocked: boolean;
  boardAccess: BoardAccess;
  /** Momento em que levantou a mão (ordem da fila) ou null. */
  handRaisedAt: number | null;
}

export interface RoomState {
  code: string;
  title: string;
  createdAt: string;
  scheduledFor: string | null;
  /**
   * Quem criou a sala (com a chave de anfitrião). O papel é derivado
   * (participante.id === hostId) e não muda durante a aula: não há transferência.
   */
  hostId: string | null;
  boardOpenToAll: boolean;
  /** "Bloquear câmeras" para a turma: vale também para quem entrar depois. */
  camerasLocked: boolean;
  /** "Bloquear microfones" para a turma: vale também para quem entrar depois. */
  micsLocked: boolean;
  stage: StageMode;
}

export interface RoomSnapshot {
  selfId: string;
  room: RoomState;
  participants: ParticipantState[];
  board: BoardSnapshot;
}

export type ParticipantPatch = { id: string } & Partial<Omit<ParticipantState, 'id'>>;

export type ErrorCode = 'FORBIDDEN' | 'INVALID' | 'NOT_FOUND' | 'RATE_LIMITED' | 'LIMIT_REACHED';

export type AckResult = { ok: true } | { ok: false; error: ErrorCode; message?: string };
export type Ack = (result: AckResult) => void;

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';
export interface Notice {
  tone: NoticeTone;
  message: string;
}

export type Point = [x: number, y: number];

// ---- Mídia (voz e vídeo pelo SFU próprio, sinalizado neste mesmo canal) ----

export type MediaSource = 'mic' | 'camera';
export type MediaKind = 'audio' | 'video';

/**
 * Parâmetros WebRTC do SFU (ICE, DTLS, RTP). Para o protocolo são objetos opacos:
 * quem os interpreta e valida é o próprio SFU no servidor e o cliente de mídia no navegador.
 */
export type MediaParams = Record<string, unknown>;

export interface TransportParams {
  id: string;
  iceParameters: MediaParams;
  iceCandidates: MediaParams[];
  dtlsParameters: MediaParams;
}

export interface ConsumerParams {
  consumerId: string;
  producerId: string;
  participantId: string;
  kind: MediaKind;
  source: MediaSource;
  rtpParameters: MediaParams;
}

export type MediaResult<T> = ({ ok: true } & T) | { ok: false; error: ErrorCode; message?: string };
export type MediaAck<T> = (result: MediaResult<T>) => void;

export interface ClientToServerEvents {
  'media:state': (payload: { mic: boolean; cam: boolean }) => void;

  // Voz e vídeo (SFU)
  'media:capabilities': (ack: MediaAck<{ rtpCapabilities: MediaParams }>) => void;
  'media:transport': (payload: { direction: 'send' | 'recv' }, ack: MediaAck<{ transport: TransportParams }>) => void;
  'media:connect': (payload: { transportId: string; dtlsParameters: MediaParams }, ack: Ack) => void;
  'media:produce': (
    payload: { transportId: string; kind: MediaKind; source: MediaSource; rtpParameters: MediaParams },
    ack: MediaAck<{ producerId: string }>,
  ) => void;
  'media:producer-pause': (payload: { producerId: string; paused: boolean }, ack: Ack) => void;
  'media:producer-close': (payload: { producerId: string }, ack: Ack) => void;
  /** Pronto para receber: o servidor passa a enviar `media:consumer-new` para cada voz/vídeo da sala. */
  'media:ready': (payload: { rtpCapabilities: MediaParams }, ack: Ack) => void;
  /** Vídeo fora da tela fica pausado; a camada (0 = 180p, 1 = 360p, 2 = 540p) segue o tamanho exibido. */
  'media:consumer-prefs': (payload: { consumerId: string; paused: boolean; spatialLayer?: number }) => void;

  // Mãos
  'hand:raise': (ack: Ack) => void;
  'hand:lower': (ack: Ack) => void;
  'hand:call': (payload: { participantId: string }, ack: Ack) => void;
  'hand:dismiss': (payload: { participantId: string }, ack: Ack) => void;
  'hand:lower-all': (ack: Ack) => void;

  // Quadro (begin/remove/clear com confirmação; extend/end em alta frequência)
  'board:begin': (payload: { id: string; style: StrokeStyle; point: Point }, ack: Ack) => void;
  'board:extend': (payload: { id: string; points: number[] }) => void;
  'board:end': (payload: { id: string }) => void;
  'board:remove': (payload: { id: string }, ack: Ack) => void;
  'board:clear': (ack: Ack) => void;
  'board:access': (payload: { participantId: string; access: 'granted' | 'revoked' }, ack: Ack) => void;
  'board:open-all': (payload: { open: boolean }, ack: Ack) => void;

  // Palco
  'stage:set': (payload: { mode: StageMode }, ack: Ack) => void;

  // Moderação
  'mod:mute-all': (ack: Ack) => void;
  'mod:mute': (payload: { participantId: string }, ack: Ack) => void;
  'mod:video-block': (payload: { participantId: string; blocked: boolean }, ack: Ack) => void;
  'mod:video-block-all': (payload: { blocked: boolean }, ack: Ack) => void;
  'mod:mic-block': (payload: { participantId: string; blocked: boolean }, ack: Ack) => void;
  'mod:mic-block-all': (payload: { blocked: boolean }, ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:snapshot': (snapshot: RoomSnapshot) => void;
  'room:updated': (patch: Partial<RoomState>) => void;

  'participant:joined': (participant: ParticipantState) => void;
  'participant:updated': (patch: ParticipantPatch) => void;
  /** Atualização em lote (silenciar todos, bloquear todos...) — 1 mensagem em vez de uma por aluno. */
  'participants:updated': (patches: ParticipantPatch[]) => void;
  'participant:left': (payload: { id: string }) => void;

  'board:begin': (payload: { id: string; authorId: string; style: StrokeStyle; point: Point }) => void;
  'board:extend': (payload: { id: string; points: number[] }) => void;
  'board:end': (payload: { id: string }) => void;
  'board:remove': (payload: { id: string }) => void;
  'board:clear': () => void;

  'media:consumer-new': (payload: ConsumerParams) => void;
  'media:consumer-closed': (payload: { consumerId: string }) => void;
  /** O servidor encerrou uma transmissão deste cliente (ex.: câmera bloqueada pelo anfitrião). */
  'media:producer-closed': (payload: { producerId: string }) => void;
  /** Quem está falando agora (ids dos participantes). */
  'media:speaking': (payload: { ids: string[] }) => void;

  'mod:force-mute': (payload: { by: string }) => void;
  'hand:called': (payload: { by: string }) => void;
  notice: (notice: Notice) => void;
  /** A mesma identidade abriu a sala em outra aba/dispositivo. */
  'session:replaced': () => void;
}

// ---- HTTP ----

export interface CreateRoomRequest {
  title?: string;
  /** ISO-8601 com fuso. Ausente = sala imediata. */
  scheduledFor?: string;
  durationMin?: number;
  timezone?: string;
}

export interface CreateRoomResponse {
  code: string;
  title: string;
  /** Chave de anfitrião de uso único — guardar só no navegador de quem criou. */
  hostKey: string;
  scheduledFor: string | null;
  durationMin: number | null;
  timezone: string | null;
}

export interface RoomInfoResponse {
  code: string;
  title: string;
  createdAt: string;
  scheduledFor: string | null;
  durationMin: number | null;
  timezone: string | null;
  participantCount: number;
  capacity: number;
}

export interface JoinRoomRequest {
  name: string;
  /** Id aleatório do cliente (segredo local); o id público é derivado dele. */
  clientId: string;
  hostKey?: string;
}

/** Voz e vídeo disponíveis: a sinalização usa o próprio canal da sala (sem serviço externo). */
export interface MediaInfo {
  kind: 'sfu';
}

export interface JoinRoomResponse {
  sessionToken: string;
  participantId: string;
  /** null = servidor sem voz e vídeo (modo prévia). */
  media: MediaInfo | null;
}

export interface ApiError {
  error: 'INVALID' | 'NOT_FOUND' | 'ROOM_FULL' | 'INTERNAL';
  message: string;
}
