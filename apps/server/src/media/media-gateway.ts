import type { ConsumerParams, MediaKind, MediaParams, MediaSource, TransportParams } from '@novera/shared';

/** Envia um evento de mídia para a conexão dona da sessão. */
export type MediaEmit = <E extends 'media:consumer-new' | 'media:consumer-closed' | 'media:producer-closed' | 'media:speaking'>(
  event: E,
  payload: E extends 'media:consumer-new'
    ? ConsumerParams
    : E extends 'media:consumer-closed'
      ? { consumerId: string }
      : E extends 'media:producer-closed'
        ? { producerId: string }
        : { ids: string[] },
) => void;

/** Sessão de mídia de UMA conexão (aba). Fecha junto com o socket. */
export interface MediaPeer {
  capabilities(): MediaParams;
  createTransport(direction: 'send' | 'recv'): Promise<TransportParams>;
  connectTransport(transportId: string, dtlsParameters: MediaParams): Promise<void>;
  produce(input: { transportId: string; kind: MediaKind; source: MediaSource; rtpParameters: MediaParams }): Promise<string>;
  pauseProducer(producerId: string, paused: boolean): Promise<void>;
  closeProducer(producerId: string): void;
  ready(rtpCapabilities: MediaParams): Promise<void>;
  setConsumerPrefs(consumerId: string, paused: boolean, spatialLayer?: number): Promise<void>;
  close(): void;
}

/**
 * Ponte entre as regras da sala e o SFU. A moderação é imposta em duas
 * camadas: evento de aplicação (UI) + esta chamada (o SFU obedece mesmo que
 * o cliente seja adulterado).
 */
export interface MediaGateway {
  readonly enabled: boolean;
  /** Abre a sessão de mídia de uma conexão. */
  join(room: string, identity: string, emit: MediaEmit): Promise<MediaPeer>;
  muteMicrophone(room: string, identity: string): Promise<void>;
  muteAllMicrophones(room: string, exceptIdentity: string | null): Promise<void>;
  /** Bloqueio pelo anfitrião: encerra a transmissão daquela origem (a regra da sala impede religar). */
  setSourceAllowed(room: string, identity: string, source: MediaSource, allowed: boolean): Promise<void>;
  close(): Promise<void>;
}

/** Sem SFU: o app funciona em "modo prévia" (sem mídia remota). */
export class DisabledMediaGateway implements MediaGateway {
  readonly enabled = false;
  async join(): Promise<MediaPeer> {
    throw new Error('Servidor sem voz e vídeo (modo prévia).');
  }
  async muteMicrophone(): Promise<void> {}
  async muteAllMicrophones(): Promise<void> {}
  async setSourceAllowed(): Promise<void> {}
  async close(): Promise<void> {}
}
