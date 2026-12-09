import {
  canDraw,
  canRaiseHand,
  canRemoveStroke,
  roleOf,
  type BoardAccess,
  type MediaSource,
  type ParticipantPatch,
  type ParticipantState,
  type Point,
  type RoomSnapshot,
  type RoomState,
  type ServerToClientEvents,
  type StageMode,
  type StrokeStyle,
} from '@novera/shared';
import type { MediaGateway } from '../media/media-gateway';
import { Board } from './board';
import { RoomError } from './room-error';

type S2C = ServerToClientEvents;

/** Difusão desacoplada do Socket.IO (permite testar o domínio isolado). */
export interface RoomBroadcaster {
  toRoom<E extends keyof S2C>(event: E, ...args: Parameters<S2C[E]>): void;
  toRoomExcept<E extends keyof S2C>(exceptId: string, event: E, ...args: Parameters<S2C[E]>): void;
  toParticipant<E extends keyof S2C>(participantId: string, event: E, ...args: Parameters<S2C[E]>): void;
}

export interface LiveRoomInfo {
  code: string;
  title: string;
  createdAt: string;
  scheduledFor: string | null;
  hostIdentity: string | null;
}

export interface LiveRoomDeps {
  broadcast: RoomBroadcaster;
  media: MediaGateway;
  maxParticipants: number;
  reconnectGraceMs: number;
  log?: (message: string, error?: unknown) => void;
  now?: () => number;
}

interface LiveParticipant extends ParticipantState {
  removalTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Estado vivo e regras de uma sala. Toda ação de cliente passa por aqui:
 * valida permissão, muda o estado, difunde e — quando é moderação de mídia —
 * pede ao SFU para impor a decisão.
 */
export class LiveRoom {
  readonly board = new Board();
  private hostId: string | null;
  private boardOpenToAll = false;
  private camerasLocked = false;
  private micsLocked = false;
  private stage: StageMode = 'videos';
  private readonly participants = new Map<string, LiveParticipant>();
  private emptySinceMs: number | null;
  private lastHandAt = 0;
  private readonly now: () => number;

  constructor(
    private readonly info: LiveRoomInfo,
    private readonly deps: LiveRoomDeps,
  ) {
    this.hostId = info.hostIdentity;
    this.now = deps.now ?? Date.now;
    this.emptySinceMs = this.now();
  }

  // ---------------------------------------------------------------- leitura

  get code(): string {
    return this.info.code;
  }

  get connectedCount(): number {
    let n = 0;
    for (const p of this.participants.values()) if (p.connected) n++;
    return n;
  }

  /** Momento em que a sala ficou vazia (para descarte por ociosidade). */
  get emptySince(): number | null {
    return this.emptySinceMs;
  }

  get currentHostId(): string | null {
    return this.hostId;
  }

  canAdmit(identity: string): boolean {
    return this.participants.has(identity) || this.participants.size < this.deps.maxParticipants;
  }

  /** Regra consultada pelo SFU a cada transmissão: câmera ou microfone bloqueado não passa. */
  canPublish(identity: string, source: MediaSource): boolean {
    const p = this.participants.get(identity);
    if (p) return !blockedOf(p, source);
    if (identity === this.hostId) return true;
    return !(source === 'camera' ? this.camerasLocked : this.micsLocked);
  }

  roomState(): RoomState {
    return {
      code: this.info.code,
      title: this.info.title,
      createdAt: this.info.createdAt,
      scheduledFor: this.info.scheduledFor,
      hostId: this.hostId,
      boardOpenToAll: this.boardOpenToAll,
      camerasLocked: this.camerasLocked,
      micsLocked: this.micsLocked,
      stage: this.stage,
    };
  }

  snapshot(selfId: string): RoomSnapshot {
    return {
      selfId,
      room: this.roomState(),
      participants: [...this.participants.values()].map(view),
      board: this.board.snapshot(),
    };
  }

  // -------------------------------------------------------------- presença

  /** Primeiro anfitrião (criador com chave válida). Não sobrescreve um existente. */
  assignInitialHost(identity: string): void {
    if (!this.hostId) this.hostId = identity;
  }

  connect(identity: string, name: string): void {
    const existing = this.participants.get(identity);
    if (existing) {
      if (existing.removalTimer) clearTimeout(existing.removalTimer);
      existing.removalTimer = null;
      existing.connected = true;
      existing.name = name;
      this.deps.broadcast.toRoomExcept(identity, 'participant:updated', { id: identity, connected: true, name });
    } else {
      if (this.participants.size >= this.deps.maxParticipants) {
        throw new RoomError('LIMIT_REACHED', `Sala cheia (${this.deps.maxParticipants} participantes).`);
      }
      const participant: LiveParticipant = {
        id: identity,
        name,
        joinedAt: this.now(),
        connected: true,
        mic: false,
        cam: false,
        videoBlocked: this.camerasLocked && identity !== this.hostId,
        micBlocked: this.micsLocked && identity !== this.hostId,
        boardAccess: 'default',
        handRaisedAt: null,
        removalTimer: null,
      };
      this.participants.set(identity, participant);
      this.deps.broadcast.toRoomExcept(identity, 'participant:joined', view(participant));
    }
    this.emptySinceMs = null;
  }

  /** Queda de conexão: mantém papel, mão e permissões durante a carência. */
  disconnect(identity: string): void {
    const p = this.participants.get(identity);
    if (!p) return;
    p.connected = false;
    this.endStrokesOf(identity);
    this.deps.broadcast.toRoomExcept(identity, 'participant:updated', { id: identity, connected: false });
    if (p.removalTimer) clearTimeout(p.removalTimer);
    p.removalTimer = setTimeout(() => this.remove(identity), this.deps.reconnectGraceMs);
    p.removalTimer.unref?.();
  }

  remove(identity: string): void {
    const p = this.participants.get(identity);
    if (!p || p.connected) return;
    if (p.removalTimer) clearTimeout(p.removalTimer);
    this.participants.delete(identity);
    this.deps.broadcast.toRoom('participant:left', { id: identity });
    if (this.participants.size === 0) this.emptySinceMs = this.now();
  }

  setMediaState(identity: string, state: { mic: boolean; cam: boolean }): void {
    const p = this.require(identity);
    const mic = state.mic && !p.micBlocked;
    const cam = state.cam && !p.videoBlocked;
    if (p.mic === mic && p.cam === cam) return;
    p.mic = mic;
    p.cam = cam;
    this.deps.broadcast.toRoom('participant:updated', { id: identity, mic: p.mic, cam: p.cam });
  }

  // ------------------------------------------------------------------ mãos

  raiseHand(identity: string): void {
    const p = this.require(identity);
    if (!canRaiseHand(this.role(identity))) throw new RoomError('FORBIDDEN', 'O anfitrião não entra na fila de mãos.');
    if (p.handRaisedAt) return;
    // Carimbo estritamente crescente: mãos no mesmo milissegundo mantêm a ordem de chegada.
    this.lastHandAt = Math.max(this.now(), this.lastHandAt + 1);
    p.handRaisedAt = this.lastHandAt;
    this.deps.broadcast.toRoom('participant:updated', { id: identity, handRaisedAt: p.handRaisedAt });
  }

  lowerHand(identity: string): void {
    const p = this.require(identity);
    if (!p.handRaisedAt) return;
    p.handRaisedAt = null;
    this.deps.broadcast.toRoom('participant:updated', { id: identity, handRaisedAt: null });
  }

  /** "Chamar": baixa a mão e avisa o aluno que ele pode falar (liberando o microfone, se estava bloqueado). */
  callHand(actor: string, target: string): void {
    this.requireHost(actor);
    const t = this.require(target);
    if (!t.handRaisedAt) throw new RoomError('INVALID', 'Essa mão já foi baixada.');
    t.handRaisedAt = null;
    this.deps.broadcast.toRoom('participant:updated', { id: target, handRaisedAt: null });
    if (t.micBlocked) this.setBlocked(actor, target, 'mic', false);
    this.deps.broadcast.toParticipant(target, 'hand:called', { by: this.nameOf(actor) });
  }

  dismissHand(actor: string, target: string): void {
    this.requireHost(actor);
    const t = this.require(target);
    if (!t.handRaisedAt) return;
    t.handRaisedAt = null;
    this.deps.broadcast.toRoom('participant:updated', { id: target, handRaisedAt: null });
  }

  lowerAllHands(actor: string): void {
    this.requireHost(actor);
    const patches: ParticipantPatch[] = [];
    for (const p of this.participants.values()) {
      if (p.handRaisedAt) {
        p.handRaisedAt = null;
        patches.push({ id: p.id, handRaisedAt: null });
      }
    }
    if (patches.length) this.deps.broadcast.toRoom('participants:updated', patches);
  }

  // ---------------------------------------------------------------- quadro

  beginStroke(actor: string, input: { id: string; style: StrokeStyle; point: Point }): void {
    const p = this.require(actor);
    if (!this.canDrawNow(p)) throw new RoomError('FORBIDDEN', 'Você não tem permissão para desenhar no quadro.');
    const stroke = this.board.begin(input.id, actor, input.style, input.point);
    this.deps.broadcast.toRoomExcept(actor, 'board:begin', {
      id: stroke.id,
      authorId: actor,
      style: input.style,
      point: [stroke.points[0], stroke.points[1]],
    });
  }

  extendStroke(actor: string, input: { id: string; points: number[] }): void {
    const stroke = this.board.get(input.id);
    const p = this.participants.get(actor);
    if (!stroke || stroke.done || stroke.authorId !== actor || !p || !this.canDrawNow(p)) return;
    const accepted = this.board.extend(input.id, input.points);
    if (accepted.length) this.deps.broadcast.toRoomExcept(actor, 'board:extend', { id: input.id, points: accepted });
  }

  endStroke(actor: string, id: string): void {
    const stroke = this.board.get(id);
    if (!stroke || stroke.authorId !== actor) return;
    if (this.board.end(id)) this.deps.broadcast.toRoomExcept(actor, 'board:end', { id });
  }

  removeStroke(actor: string, id: string): void {
    this.require(actor);
    const stroke = this.board.get(id);
    if (!stroke) throw new RoomError('NOT_FOUND', 'Esse traço não existe mais.');
    if (!canRemoveStroke(this.role(actor), actor, stroke.authorId)) {
      throw new RoomError('FORBIDDEN', 'Você só pode desfazer os seus traços.');
    }
    this.board.remove(id);
    this.deps.broadcast.toRoomExcept(actor, 'board:remove', { id });
  }

  clearBoard(actor: string): void {
    this.requireHost(actor);
    this.board.clear();
    this.deps.broadcast.toRoomExcept(actor, 'board:clear');
  }

  setBoardAccess(actor: string, target: string, access: Exclude<BoardAccess, 'default'>): void {
    this.requireHost(actor);
    const t = this.requireNonHost(target);
    if (t.boardAccess === access) return;
    t.boardAccess = access;
    this.deps.broadcast.toRoom('participant:updated', { id: target, boardAccess: access });
    if (!this.canDrawNow(t)) this.endStrokesOf(target);
    this.deps.broadcast.toParticipant(target, 'notice', {
      tone: access === 'granted' ? 'success' : 'info',
      message: access === 'granted' ? 'O anfitrião liberou o quadro para você.' : 'Seu acesso ao quadro foi encerrado.',
    });
  }

  /** Abre/fecha o quadro para a turma e zera as exceções individuais. */
  setBoardOpenToAll(actor: string, open: boolean): void {
    this.requireHost(actor);
    this.boardOpenToAll = open;
    const patches: ParticipantPatch[] = [];
    for (const p of this.participants.values()) {
      if (p.boardAccess !== 'default') {
        p.boardAccess = 'default';
        patches.push({ id: p.id, boardAccess: 'default' });
      }
    }
    this.deps.broadcast.toRoom('room:updated', { boardOpenToAll: open });
    if (patches.length) this.deps.broadcast.toRoom('participants:updated', patches);
    if (!open) for (const p of this.participants.values()) if (!this.canDrawNow(p)) this.endStrokesOf(p.id);
    this.deps.broadcast.toRoomExcept(actor, 'notice', {
      tone: 'info',
      message: open ? 'O quadro foi liberado para todos.' : 'O quadro voltou a ser só do anfitrião.',
    });
  }

  setStage(actor: string, mode: StageMode): void {
    this.requireHost(actor);
    if (this.stage === mode) return;
    this.stage = mode;
    this.deps.broadcast.toRoom('room:updated', { stage: mode });
  }

  // ------------------------------------------------------------- moderação

  muteAll(actor: string): void {
    this.requireHost(actor);
    const patches: ParticipantPatch[] = [];
    for (const p of this.participants.values()) {
      if (p.id !== actor && p.mic) {
        p.mic = false;
        patches.push({ id: p.id, mic: false });
      }
    }
    if (patches.length) this.deps.broadcast.toRoom('participants:updated', patches);
    this.deps.broadcast.toRoomExcept(actor, 'mod:force-mute', { by: this.nameOf(actor) });
    this.mediaCall(this.deps.media.muteAllMicrophones(this.code, actor), 'silenciar todos');
  }

  mute(actor: string, target: string): void {
    this.requireHost(actor);
    const t = this.requireNonHost(target);
    if (t.mic) {
      t.mic = false;
      this.deps.broadcast.toRoom('participant:updated', { id: target, mic: false });
    }
    this.deps.broadcast.toParticipant(target, 'mod:force-mute', { by: this.nameOf(actor) });
    this.mediaCall(this.deps.media.muteMicrophone(this.code, target), 'silenciar');
  }

  setVideoBlocked(actor: string, target: string, blocked: boolean): void {
    this.setBlocked(actor, target, 'camera', blocked);
  }

  setMicBlocked(actor: string, target: string, blocked: boolean): void {
    this.setBlocked(actor, target, 'mic', blocked);
  }

  /** Bloqueio para a turma: vale para os presentes e para quem entrar depois. */
  setCamerasLocked(actor: string, locked: boolean): void {
    this.setLocked(actor, 'camera', locked);
  }

  setMicsLocked(actor: string, locked: boolean): void {
    this.setLocked(actor, 'mic', locked);
  }

  /*
   * Não há transferência de anfitrião: só quem criou a sala controla a aula.
   * Se cair ou sair, o papel continua com ele e volta quando ele reentra.
   */

  // --------------------------------------------------------------- apoio

  private role(identity: string) {
    return roleOf(identity, this.hostId);
  }

  private canDrawNow(p: LiveParticipant): boolean {
    return canDraw(this.role(p.id), p.boardAccess, { boardOpenToAll: this.boardOpenToAll });
  }

  private endStrokesOf(identity: string): void {
    for (const id of this.board.endAllBy(identity)) this.deps.broadcast.toRoom('board:end', { id });
  }

  private nameOf(identity: string): string {
    return this.participants.get(identity)?.name ?? 'O anfitrião';
  }

  private setBlocked(actor: string, target: string, source: MediaSource, blocked: boolean): void {
    this.requireHost(actor);
    const t = this.requireNonHost(target);
    if (blockedOf(t, source) === blocked) return;
    this.deps.broadcast.toRoom('participant:updated', applyBlock(t, source, blocked));
    this.deps.broadcast.toParticipant(target, 'notice', {
      tone: blocked ? 'warning' : 'info',
      message: `O anfitrião ${blocked ? 'bloqueou' : 'liberou'} ${source === 'camera' ? 'sua câmera' : 'seu microfone'}.`,
    });
    this.mediaCall(this.deps.media.setSourceAllowed(this.code, target, source, !blocked), `bloquear ${DEVICE[source]}`);
  }

  private setLocked(actor: string, source: MediaSource, locked: boolean): void {
    this.requireHost(actor);
    if (source === 'camera') this.camerasLocked = locked;
    else this.micsLocked = locked;
    const patches: ParticipantPatch[] = [];
    for (const p of this.participants.values()) {
      if (p.id === this.hostId || blockedOf(p, source) === locked) continue;
      patches.push(applyBlock(p, source, locked));
      this.mediaCall(this.deps.media.setSourceAllowed(this.code, p.id, source, !locked), `bloquear ${DEVICE[source]} da turma`);
    }
    this.deps.broadcast.toRoom('room:updated', source === 'camera' ? { camerasLocked: locked } : { micsLocked: locked });
    if (patches.length) this.deps.broadcast.toRoom('participants:updated', patches);
    this.deps.broadcast.toRoomExcept(actor, 'notice', {
      tone: locked ? 'warning' : 'info',
      message: `O anfitrião ${locked ? 'bloqueou' : 'liberou'} ${source === 'camera' ? 'as câmeras' : 'os microfones'} da turma.`,
    });
  }

  private require(identity: string): LiveParticipant {
    const p = this.participants.get(identity);
    if (!p) throw new RoomError('NOT_FOUND', 'Participante não encontrado.');
    return p;
  }

  private requireHost(identity: string): void {
    if (identity !== this.hostId) throw new RoomError('FORBIDDEN', 'Apenas o anfitrião pode fazer isso.');
  }

  private requireNonHost(identity: string): LiveParticipant {
    if (identity === this.hostId) throw new RoomError('INVALID', 'Essa ação não se aplica ao anfitrião.');
    return this.require(identity);
  }

  private mediaCall(promise: Promise<void>, what: string): void {
    promise.catch((err) => this.deps.log?.(`falha na mídia ao ${what} (sala ${this.code})`, err));
  }
}

const DEVICE: Record<MediaSource, string> = { camera: 'câmera', mic: 'microfone' };

const blockedOf = (p: ParticipantState, source: MediaSource) => (source === 'camera' ? p.videoBlocked : p.micBlocked);

/** Aplica o bloqueio (desligando o aparelho) e devolve a mudança a difundir. */
function applyBlock(p: LiveParticipant, source: MediaSource, blocked: boolean): ParticipantPatch {
  if (source === 'camera') {
    p.videoBlocked = blocked;
    if (blocked) p.cam = false;
    return { id: p.id, videoBlocked: blocked, cam: p.cam };
  }
  p.micBlocked = blocked;
  if (blocked) p.mic = false;
  return { id: p.id, micBlocked: blocked, mic: p.mic };
}

function view(p: LiveParticipant): ParticipantState {
  const { removalTimer: _timer, ...state } = p;
  return state;
}
