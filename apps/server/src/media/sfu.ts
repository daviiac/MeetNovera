import * as mediasoup from 'mediasoup';
import type { types as ms } from 'mediasoup';
import type { MediaKind, MediaParams, MediaSource, TransportParams } from '@novera/shared';
import { RoomError } from '../live/room-error';
import type { MediaEmit, MediaGateway, MediaPeer } from './media-gateway';

export interface SfuConfig {
  /** Endereço IP público anunciado aos navegadores (o IP do servidor na internet). */
  announcedAddress: string;
  /** Interface local onde o SFU escuta (0.0.0.0 = todas). */
  listenIp: string;
  /** Porta do primeiro processo de mídia; cada processo usa a seguinte (UDP e TCP). */
  portBase: number;
  /** Processos de mídia (um por núcleo). Cada sala fica inteira em um deles. */
  workers: number;
}

/** Regra de publicação vinda da sala (ex.: câmera bloqueada pelo anfitrião). */
export type PublishPolicy = (room: string, identity: string, source: MediaSource) => boolean;
type Log = (message: string, error?: unknown) => void;

interface ProducerData extends ms.AppData {
  identity: string;
  source: MediaSource;
}

/** Opus para voz e VP8 para vídeo: suportados por Chrome, Edge, Firefox e Safari atuais. */
const MEDIA_CODECS: ms.RouterRtpCodecCapability[] = [
  { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
  { kind: 'video', mimeType: 'video/VP8', clockRate: 90000, parameters: { 'x-google-start-bitrate': 600 } },
];

/** Limite de envio por pessoa (vídeo 540p + voz), protege o servidor de um cliente exagerado. */
const MAX_INCOMING_BITRATE = 1_500_000;

interface Slot {
  worker: ms.Worker;
  webRtcServer: ms.WebRtcServer;
  rooms: number;
}

/**
 * SFU próprio (mediasoup) dentro do servidor da plataforma: recebe a voz e o
 * vídeo de cada pessoa uma vez e repassa a quem está na sala. Não depende de
 * nenhum serviço externo — a sinalização usa o mesmo canal Socket.IO da aula.
 */
export class MediasoupSfu implements MediaGateway {
  readonly enabled = true;
  private readonly rooms = new Map<string, SfuRoom>();
  private readonly pending = new Map<string, Promise<SfuRoom>>();

  private constructor(
    private readonly slots: Slot[],
    private readonly policy: PublishPolicy,
    private readonly log: Log,
  ) {}

  static async start(config: SfuConfig, policy: PublishPolicy, log: Log): Promise<MediasoupSfu> {
    const slots: Slot[] = [];
    for (let i = 0; i < Math.max(1, config.workers); i++) {
      const worker = await mediasoup.createWorker({ logLevel: 'warn' });
      worker.on('died', (err) => {
        log(`mídia: o processo ${i} parou inesperadamente; reiniciando o servidor`, err);
        setTimeout(() => process.exit(1), 2000);
      });
      const port = config.portBase + i;
      const webRtcServer = await worker.createWebRtcServer({
        listenInfos: [
          { protocol: 'udp', ip: config.listenIp, announcedAddress: config.announcedAddress, port },
          { protocol: 'tcp', ip: config.listenIp, announcedAddress: config.announcedAddress, port },
        ],
      });
      slots.push({ worker, webRtcServer, rooms: 0 });
    }
    return new MediasoupSfu(slots, policy, log);
  }

  async join(code: string, identity: string, emit: MediaEmit): Promise<MediaPeer> {
    let room = await this.room(code);
    // A sala pode ter fechado (último a sair) enquanto esperávamos: abre outra.
    if (room.closed) room = await this.room(code);
    const peer = new Peer(room, identity, emit);
    room.peers.add(peer);
    return peer;
  }

  async muteMicrophone(code: string, identity: string): Promise<void> {
    await this.forPeers(code, (p) => p.identity === identity, (p) => p.pauseSource('mic'));
  }

  async muteAllMicrophones(code: string, exceptIdentity: string | null): Promise<void> {
    await this.forPeers(code, (p) => p.identity !== exceptIdentity, (p) => p.pauseSource('mic'));
  }

  async setSourceAllowed(code: string, identity: string, source: MediaSource, allowed: boolean): Promise<void> {
    // Liberar não exige nada aqui: a próxima publicação consulta a regra da sala.
    if (allowed) return;
    await this.forPeers(code, (p) => p.identity === identity, async (p) => p.closeSource(source));
  }

  async close(): Promise<void> {
    for (const slot of this.slots) slot.worker.close();
    this.rooms.clear();
  }

  /** Uso dos processos de mídia, para o log de saúde. */
  stats(): { rooms: number; peers: number } {
    let peers = 0;
    for (const room of this.rooms.values()) peers += room.peers.size;
    return { rooms: this.rooms.size, peers };
  }

  private async forPeers(code: string, match: (p: Peer) => boolean, fn: (p: Peer) => Promise<void>): Promise<void> {
    const room = this.rooms.get(code);
    if (!room) return;
    await Promise.allSettled([...room.peers].filter(match).map(fn));
  }

  private room(code: string): Promise<SfuRoom> {
    const existing = this.rooms.get(code);
    if (existing && !existing.closed) return Promise.resolve(existing);
    let creating = this.pending.get(code);
    if (!creating) {
      creating = this.createRoom(code).finally(() => this.pending.delete(code));
      this.pending.set(code, creating);
    }
    return creating;
  }

  private async createRoom(code: string): Promise<SfuRoom> {
    // Sala nova vai para o processo com menos salas.
    const slot = this.slots.reduce((a, b) => (b.rooms < a.rooms ? b : a));
    const router = await slot.worker.createRouter({ mediaCodecs: MEDIA_CODECS });
    const levels = await router.createAudioLevelObserver({ maxEntries: 4, threshold: -55, interval: 400 });
    slot.rooms++;
    const room = new SfuRoom(code, router, levels, slot.webRtcServer, this.policy, this.log, () => {
      slot.rooms--;
      if (this.rooms.get(code) === room) this.rooms.delete(code);
    });
    this.rooms.set(code, room);
    return room;
  }
}

class SfuRoom {
  readonly peers = new Set<Peer>();
  closed = false;
  private speaking: string[] = [];

  constructor(
    readonly code: string,
    readonly router: ms.Router,
    readonly levels: ms.AudioLevelObserver,
    readonly webRtcServer: ms.WebRtcServer,
    readonly policy: PublishPolicy,
    readonly log: Log,
    private readonly onClose: () => void,
  ) {
    levels.on('volumes', (volumes) => {
      this.setSpeaking([...new Set(volumes.map((v) => (v.producer.appData as ProducerData).identity))]);
    });
    levels.on('silence', () => this.setSpeaking([]));
  }

  /** Todas as transmissões abertas na sala, exceto as de `except`. */
  *producers(except: Peer): Generator<ms.Producer<ProducerData>> {
    for (const peer of this.peers) if (peer !== except) yield* peer.producers.values();
  }

  leave(peer: Peer): void {
    this.peers.delete(peer);
    if (this.peers.size === 0 && !this.closed) {
      this.closed = true;
      this.router.close();
      this.onClose();
    }
  }

  private setSpeaking(ids: string[]): void {
    const sorted = ids.sort();
    if (sorted.length === this.speaking.length && sorted.every((id, i) => id === this.speaking[i])) return;
    this.speaking = sorted;
    for (const peer of this.peers) peer.emit('media:speaking', { ids: sorted });
  }
}

class Peer implements MediaPeer {
  private rtpCapabilities: ms.RtpCapabilities | null = null;
  private readonly transports = new Map<string, ms.WebRtcTransport>();
  readonly producers = new Map<string, ms.Producer<ProducerData>>();
  private readonly consumers = new Map<string, ms.Consumer>();
  private closed = false;

  constructor(
    private readonly room: SfuRoom,
    readonly identity: string,
    readonly emit: MediaEmit,
  ) {}

  capabilities(): MediaParams {
    return this.room.router.rtpCapabilities as unknown as MediaParams;
  }

  async createTransport(direction: 'send' | 'recv'): Promise<TransportParams> {
    this.assertOpen();
    // Uma conexão de envio e uma de recebimento por aba: recriar substitui a anterior.
    for (const t of this.transports.values()) if (t.appData.direction === direction) t.close();

    const transport = await this.room.router.createWebRtcTransport({
      webRtcServer: this.room.webRtcServer,
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate: 800_000,
      appData: { direction },
    });
    if (this.closed) {
      transport.close();
      throw new RoomError('INVALID', 'Conexão de mídia encerrada.');
    }
    if (direction === 'send') await transport.setMaxIncomingBitrate(MAX_INCOMING_BITRATE).catch(() => undefined);

    this.transports.set(transport.id, transport);
    transport.observer.on('close', () => this.transports.delete(transport.id));
    transport.on('dtlsstatechange', (state) => {
      if (state === 'failed' || state === 'closed') transport.close();
    });

    return {
      id: transport.id,
      iceParameters: transport.iceParameters as unknown as MediaParams,
      iceCandidates: transport.iceCandidates as unknown as MediaParams[],
      dtlsParameters: transport.dtlsParameters as unknown as MediaParams,
    };
  }

  async connectTransport(transportId: string, dtlsParameters: MediaParams): Promise<void> {
    await this.transport(transportId).connect({ dtlsParameters: dtlsParameters as unknown as ms.DtlsParameters });
  }

  async produce(input: { transportId: string; kind: MediaKind; source: MediaSource; rtpParameters: MediaParams }): Promise<string> {
    const transport = this.transport(input.transportId);
    if (transport.appData.direction !== 'send') throw new RoomError('INVALID', 'Conexão de mídia incorreta.');
    if (!this.room.policy(this.room.code, this.identity, input.source)) {
      throw new RoomError(
        'FORBIDDEN',
        input.source === 'camera' ? 'Sua câmera está bloqueada pelo anfitrião.' : 'Seu microfone está bloqueado pelo anfitrião.',
      );
    }
    // Uma transmissão por origem (um microfone, uma câmera).
    this.closeSource(input.source);

    const producer = await transport.produce<ProducerData>({
      kind: input.kind,
      rtpParameters: input.rtpParameters as unknown as ms.RtpParameters,
      appData: { identity: this.identity, source: input.source },
    });
    if (this.closed) {
      producer.close();
      throw new RoomError('INVALID', 'Conexão de mídia encerrada.');
    }
    this.producers.set(producer.id, producer);
    producer.observer.on('close', () => this.producers.delete(producer.id));
    if (producer.kind === 'audio') {
      this.room.levels.addProducer({ producerId: producer.id }).catch(() => undefined);
    }

    // Entrega a nova transmissão a quem já está na sala.
    for (const peer of this.room.peers) if (peer !== this) void peer.consume(producer);
    return producer.id;
  }

  async pauseProducer(producerId: string, paused: boolean): Promise<void> {
    const producer = this.producers.get(producerId);
    if (!producer) return;
    if (paused) return producer.pause();
    if (!this.room.policy(this.room.code, this.identity, producer.appData.source)) {
      throw new RoomError('FORBIDDEN', 'Sem permissão para transmitir.');
    }
    await producer.resume();
  }

  closeProducer(producerId: string): void {
    this.producers.get(producerId)?.close();
  }

  async ready(rtpCapabilities: MediaParams): Promise<void> {
    this.assertOpen();
    if (![...this.transports.values()].some((t) => t.appData.direction === 'recv')) {
      throw new RoomError('INVALID', 'Crie a conexão de recebimento antes.');
    }
    this.rtpCapabilities = rtpCapabilities as unknown as ms.RtpCapabilities;
    await Promise.allSettled([...this.room.producers(this)].map((p) => this.consume(p)));
  }

  async setConsumerPrefs(consumerId: string, paused: boolean, spatialLayer?: number): Promise<void> {
    const consumer = this.consumers.get(consumerId);
    if (!consumer) return;
    if (paused) return consumer.pause();
    if (consumer.kind === 'video' && spatialLayer !== undefined) {
      await consumer.setPreferredLayers({ spatialLayer, temporalLayer: 2 });
    }
    await consumer.resume();
  }

  /** Silenciar pelo anfitrião: pausa no servidor (o aluno pode religar, regra "silenciar brando"). */
  async pauseSource(source: MediaSource): Promise<void> {
    await Promise.allSettled([...this.producers.values()].filter((p) => p.appData.source === source).map((p) => p.pause()));
  }

  /** Encerra a transmissão de uma origem e avisa o dono (ex.: câmera bloqueada). */
  closeSource(source: MediaSource): void {
    for (const producer of [...this.producers.values()]) {
      if (producer.appData.source !== source) continue;
      producer.close();
      this.emit('media:producer-closed', { producerId: producer.id });
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    // Fechar as conexões encerra transmissões e recepções; quem assistia recebe `media:consumer-closed`.
    for (const transport of [...this.transports.values()]) transport.close();
    this.room.leave(this);
  }

  /** Recebe a transmissão de outra pessoa (começa pausada; o cliente decide quando ligar). */
  async consume(producer: ms.Producer<ProducerData>): Promise<void> {
    const caps = this.rtpCapabilities;
    const recv = [...this.transports.values()].find((t) => t.appData.direction === 'recv');
    if (this.closed || !caps || !recv || producer.closed) return;
    if (!this.room.router.canConsume({ producerId: producer.id, rtpCapabilities: caps })) return;

    let consumer: ms.Consumer;
    try {
      consumer = await recv.consume({ producerId: producer.id, rtpCapabilities: caps, paused: true });
    } catch (err) {
      if (!producer.closed && !recv.closed) this.room.log('mídia: falha ao entregar transmissão', err);
      return;
    }
    if (this.closed) return consumer.close();

    this.consumers.set(consumer.id, consumer);
    consumer.observer.on('close', () => this.consumers.delete(consumer.id));
    consumer.on('producerclose', () => {
      this.consumers.delete(consumer.id);
      this.emit('media:consumer-closed', { consumerId: consumer.id });
    });
    if (consumer.kind === 'video') await consumer.setPreferredLayers({ spatialLayer: 0, temporalLayer: 2 }).catch(() => undefined);

    this.emit('media:consumer-new', {
      consumerId: consumer.id,
      producerId: producer.id,
      participantId: producer.appData.identity,
      kind: consumer.kind,
      source: producer.appData.source,
      rtpParameters: consumer.rtpParameters as unknown as MediaParams,
    });
  }

  private transport(id: string): ms.WebRtcTransport {
    this.assertOpen();
    const transport = this.transports.get(id);
    if (!transport) throw new RoomError('NOT_FOUND', 'Conexão de mídia não encontrada.');
    return transport;
  }

  private assertOpen(): void {
    if (this.closed || this.room.closed) throw new RoomError('INVALID', 'Conexão de mídia encerrada.');
  }
}
