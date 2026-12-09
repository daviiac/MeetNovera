import { useCallback, useEffect, useRef, useState } from 'react';
import { Device, type types } from 'mediasoup-client';
import type { ClientToServerEvents, ConsumerParams, MediaInfo, MediaKind, MediaResult } from '@novera/shared';
import { useRoom, type RoomSocket } from '../classroom/RoomConnection';
import { useRoomStore } from '../classroom/roomStore';

export interface VideoViewState {
  visible: boolean;
  /** Altura exibida em pixels reais (CSS × densidade da tela). */
  height: number;
}

export interface RemoteMedia {
  video?: MediaStreamTrack;
  audio?: MediaStreamTrack;
  /** O vídeo informa se está na tela e o tamanho: fora da tela pausa, tile pequeno recebe 180p. */
  setView: (view: VideoViewState) => void;
}

export interface ClassroomMedia {
  /** `sfu` = voz e vídeo pelo servidor da plataforma; `preview` = sem servidor de mídia (só local). */
  mode: 'sfu' | 'preview';
  micOn: boolean;
  camOn: boolean;
  localVideo: MediaStreamTrack | null;
  remote: ReadonlyMap<string, RemoteMedia>;
  speaking: ReadonlySet<string>;
  error: string | null;
  setMic: (on: boolean) => Promise<void>;
  setCam: (on: boolean) => Promise<void>;
}

interface Options {
  media: MediaInfo | null;
  initialMic: boolean;
  initialCam: boolean;
  /** Cancelamento de ruído do navegador na captura do microfone. */
  noiseSuppression: boolean;
}

/** Captura em 540p; o envio sai em três camadas (180p, 360p, 540p) e cada aluno recebe a que cabe no tile. */
const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 960 },
  height: { ideal: 540 },
  frameRate: { ideal: 24, max: 30 },
};
const SIMULCAST: RTCRtpEncodingParameters[] = [
  { scaleResolutionDownBy: 3, maxBitrate: 150_000 },
  { scaleResolutionDownBy: 1.5, maxBitrate: 450_000 },
  { scaleResolutionDownBy: 1, maxBitrate: 900_000 },
];
const REQUEST_TIMEOUT_MS = 10_000;

const layerFor = (height: number) => (height > 400 ? 2 : height > 200 ? 1 : 0);

function describeError(err: unknown, device: 'câmera' | 'microfone'): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError') return `Permissão de ${device} negada no navegador.`;
  if (name === 'NotFoundError') return `Nenhum(a) ${device} encontrado(a).`;
  if (name === 'NotReadableError') return `A ${device} está em uso por outro aplicativo.`;
  if (err instanceof MediaRequestError) return err.message;
  return `Não foi possível acessar o(a) ${device}.`;
}

class MediaRequestError extends Error {}

/** Resposta de sucesso de cada pedido (sem o campo `ok`). */
type AckEvents = {
  [E in keyof ClientToServerEvents]: Parameters<ClientToServerEvents[E]> extends [...unknown[], (result: infer R) => void]
    ? Omit<Extract<R, { ok: true }>, 'ok'>
    : never;
};

/** Pedido de mídia com resposta (e prazo); recusas viram erro com a mensagem do servidor. */
async function request<E extends 'media:capabilities' | 'media:transport' | 'media:connect' | 'media:produce' | 'media:producer-pause' | 'media:producer-close' | 'media:ready'>(
  socket: RoomSocket,
  event: E,
  ...payload: Parameters<ClientToServerEvents[E]> extends [infer P, unknown] ? [P] : []
): Promise<AckEvents[E]> {
  const timed = socket.timeout(REQUEST_TIMEOUT_MS);
  const emit = timed.emitWithAck.bind(timed) as unknown as (event: string, ...args: unknown[]) => Promise<MediaResult<object>>;
  const result = await emit(event, ...payload);
  if (!result.ok) throw new MediaRequestError(result.message ?? 'O servidor recusou a ação de mídia.');
  return result as AckEvents[E];
}

interface Session {
  closed: boolean;
  send: types.Transport | null;
  recv: types.Transport | null;
  consumers: Map<string, { consumer: types.Consumer; participantId: string; kind: MediaKind }>;
  /** Encerrados pelo servidor antes de terminarmos de recebê-los. */
  closedEarly: Set<string>;
}

/**
 * Voz e vídeo da sala pelo SFU próprio da plataforma. A sinalização usa o mesmo
 * canal Socket.IO da aula; a mídia vai direto do navegador ao servidor (UDP, ou
 * TCP quando a rede bloqueia UDP). Nenhum serviço externo é usado.
 */
export function useClassroomMedia({ media, initialMic, initialCam, noiseSuppression }: Options): ClassroomMedia {
  const { socket } = useRoom();
  const live = useRoomStore((st) => st.status === 'live');

  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [localVideo, setLocalVideo] = useState<MediaStreamTrack | null>(null);
  const [remote, setRemote] = useState<Map<string, RemoteMedia>>(() => new Map());
  const [speaking, setSpeaking] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const session = useRef<Session | null>(null);
  const local = useRef({
    micTrack: null as MediaStreamTrack | null,
    camTrack: null as MediaStreamTrack | null,
    micProducer: null as types.Producer | null,
    camProducer: null as types.Producer | null,
  });
  const desired = useRef({ mic: initialMic, cam: initialCam });
  /** Operações de cada aparelho em fila (ligar/desligar rápido não cria trilhas duplicadas). */
  const queues = useRef({ mic: Promise.resolve(), cam: Promise.resolve() });
  const unmounted = useRef(false);

  // ---------------------------------------------- vídeo recebido: visibilidade e camada
  const views = useRef(new Map<string, VideoViewState>());
  const sentPrefs = useRef(new Map<string, string>());
  const viewSetters = useRef(new Map<string, (view: VideoViewState) => void>());
  const prefTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const applyVideoPrefs = useCallback(
    (participantId: string) => {
      const s = session.current;
      if (!s) return;
      const view = views.current.get(participantId) ?? { visible: false, height: 0 };
      for (const [consumerId, entry] of s.consumers) {
        if (entry.participantId !== participantId || entry.kind !== 'video') continue;
        const prefs = { consumerId, paused: !view.visible, spatialLayer: layerFor(view.height) };
        const key = `${prefs.paused}:${prefs.spatialLayer}`;
        if (sentPrefs.current.get(consumerId) === key) continue;
        sentPrefs.current.set(consumerId, key);
        socket.emit('media:consumer-prefs', prefs);
      }
    },
    [socket],
  );

  const setterFor = useCallback(
    (participantId: string) => {
      let setter = viewSetters.current.get(participantId);
      if (!setter) {
        setter = (view) => {
          views.current.set(participantId, view);
          clearTimeout(prefTimers.current.get(participantId));
          // Agrupa mudanças rápidas (redimensionar, trocar de página).
          prefTimers.current.set(participantId, setTimeout(() => applyVideoPrefs(participantId), 150));
        };
        viewSetters.current.set(participantId, setter);
      }
      return setter;
    },
    [applyVideoPrefs],
  );

  const publishRemote = useCallback(() => {
    const s = session.current;
    const next = new Map<string, RemoteMedia>();
    if (s) {
      for (const { consumer, participantId, kind } of s.consumers.values()) {
        const entry = next.get(participantId) ?? { setView: setterFor(participantId) };
        if (kind === 'audio') entry.audio = consumer.track;
        else entry.video = consumer.track;
        next.set(participantId, entry);
      }
    }
    setRemote(next);
  }, [setterFor]);

  // ---------------------------------------------- publicação local
  const ensureMicProducer = useCallback(async () => {
    const s = session.current;
    const l = local.current;
    if (!s?.send || !l.micTrack || l.micProducer) return;
    const producer = await s.send.produce({
      track: l.micTrack,
      stopTracks: false,
      codecOptions: { opusDtx: true, opusFec: true },
      appData: { source: 'mic' },
    });
    if (s.closed) return producer.close();
    l.micProducer = producer;
    if (!desired.current.mic) {
      producer.pause();
      await request(socket, 'media:producer-pause', { producerId: producer.id, paused: true }).catch(() => undefined);
    }
  }, [socket]);

  const ensureCamProducer = useCallback(async () => {
    const s = session.current;
    const l = local.current;
    if (!s?.send || !l.camTrack || l.camProducer) return;
    const producer = await s.send.produce({
      track: l.camTrack,
      stopTracks: false,
      encodings: SIMULCAST,
      codecOptions: { videoGoogleStartBitrate: 600 },
      appData: { source: 'camera' },
    });
    if (s.closed) return producer.close();
    l.camProducer = producer;
  }, []);

  const stopCamera = useCallback(() => {
    const l = local.current;
    const producer = l.camProducer;
    l.camProducer = null;
    if (producer) {
      producer.close();
      void request(socket, 'media:producer-close', { producerId: producer.id }).catch(() => undefined);
    }
    l.camTrack?.stop();
    l.camTrack = null;
    setLocalVideo(null);
    setCamOn(false);
  }, [socket]);

  const enqueue = useCallback((device: 'mic' | 'cam', op: () => Promise<void>) => {
    const next = queues.current[device].then(op, op);
    queues.current[device] = next.catch(() => undefined);
    return next;
  }, []);

  // ---------------------------------------------- sessão com o SFU (refeita a cada reconexão)
  useEffect(() => {
    if (!media || !live) return;
    const s: Session = { closed: false, send: null, recv: null, consumers: new Map(), closedEarly: new Set() };
    session.current = s;

    const onConsumer = async (p: ConsumerParams) => {
      if (s.closed || !s.recv) return;
      try {
        const consumer = await s.recv.consume({
          id: p.consumerId,
          producerId: p.producerId,
          kind: p.kind,
          rtpParameters: p.rtpParameters as unknown as types.RtpParameters,
        });
        if (s.closed || s.closedEarly.delete(p.consumerId)) return consumer.close();
        s.consumers.set(p.consumerId, { consumer, participantId: p.participantId, kind: p.kind });
        publishRemote();
        if (p.kind === 'audio') socket.emit('media:consumer-prefs', { consumerId: p.consumerId, paused: false });
        else applyVideoPrefs(p.participantId);
      } catch {
        /* transmissão encerrada no meio do caminho */
      }
    };
    const onConsumerClosed = ({ consumerId }: { consumerId: string }) => {
      const entry = s.consumers.get(consumerId);
      if (!entry) return void s.closedEarly.add(consumerId);
      entry.consumer.close();
      s.consumers.delete(consumerId);
      sentPrefs.current.delete(consumerId);
      publishRemote();
    };
    const onProducerClosed = ({ producerId }: { producerId: string }) => {
      const l = local.current;
      if (l.camProducer?.id === producerId) {
        desired.current.cam = false;
        stopCamera();
      } else if (l.micProducer?.id === producerId) {
        l.micProducer.close();
        l.micProducer = null;
      }
    };
    const onSpeaking = ({ ids }: { ids: string[] }) => setSpeaking(new Set(ids));

    socket.on('media:consumer-new', onConsumer);
    socket.on('media:consumer-closed', onConsumerClosed);
    socket.on('media:producer-closed', onProducerClosed);
    socket.on('media:speaking', onSpeaking);

    const connectHandler =
      (transport: types.Transport) =>
      ({ dtlsParameters }: { dtlsParameters: types.DtlsParameters }, done: () => void, fail: (e: Error) => void) => {
        request(socket, 'media:connect', { transportId: transport.id, dtlsParameters: dtlsParameters as unknown as Record<string, unknown> }).then(
          () => done(),
          fail,
        );
      };
    const watch = (transport: types.Transport) =>
      transport.on('connectionstatechange', (state) => {
        if (state === 'failed' && !s.closed) {
          setError('A conexão de voz e vídeo falhou. Verifique a internet; o quadro e as mãos seguem funcionando.');
        }
      });

    (async () => {
      const { rtpCapabilities } = await request(socket, 'media:capabilities');
      const device = new Device();
      await device.load({ routerRtpCapabilities: rtpCapabilities as unknown as types.RtpCapabilities });
      if (s.closed) return;

      // Sem servidores STUN/TURN de terceiros: o próprio servidor tem IP público.
      const sendParams = (await request(socket, 'media:transport', { direction: 'send' })).transport;
      const send = device.createSendTransport({ ...(sendParams as unknown as types.TransportOptions), iceServers: [] });
      send.on('connect', connectHandler(send));
      send.on('produce', ({ kind, rtpParameters, appData }, done, fail) => {
        request(socket, 'media:produce', {
          transportId: send.id,
          kind,
          source: appData.source === 'camera' ? 'camera' : 'mic',
          rtpParameters: rtpParameters as unknown as Record<string, unknown>,
        }).then(({ producerId }) => done({ id: producerId }), fail);
      });
      watch(send);
      s.send = send;

      const recvParams = (await request(socket, 'media:transport', { direction: 'recv' })).transport;
      const recv = device.createRecvTransport({ ...(recvParams as unknown as types.TransportOptions), iceServers: [] });
      recv.on('connect', connectHandler(recv));
      watch(recv);
      s.recv = recv;
      if (s.closed) return;

      await request(socket, 'media:ready', { rtpCapabilities: device.recvRtpCapabilities as unknown as Record<string, unknown> });

      // Publica o que já estava ligado (antessala ou antes de reconectar).
      await Promise.all([
        enqueue('mic', ensureMicProducer).catch((e: unknown) => !s.closed && setError(describeError(e, 'microfone'))),
        enqueue('cam', ensureCamProducer).catch((e: unknown) => {
          if (s.closed) return;
          setError(describeError(e, 'câmera'));
          desired.current.cam = false;
          stopCamera();
        }),
      ]);
    })().catch((err: unknown) => {
      if (s.closed) return;
      console.warn('[mídia] falha ao conectar a voz e o vídeo', err);
      const unsupported = err instanceof Error && err.name === 'UnsupportedError';
      setError(
        unsupported
          ? 'Este navegador não suporta voz e vídeo. Use Chrome, Edge, Firefox ou Safari atualizados.'
          : 'Não foi possível conectar a voz e o vídeo. O quadro e a moderação seguem funcionando.',
      );
    });

    return () => {
      s.closed = true;
      socket.off('media:consumer-new', onConsumer);
      socket.off('media:consumer-closed', onConsumerClosed);
      socket.off('media:producer-closed', onProducerClosed);
      socket.off('media:speaking', onSpeaking);
      // Fechar as conexões encerra transmissões e recepções; as trilhas locais continuam
      // (ao reconectar, o que estava ligado é publicado de novo).
      s.send?.close();
      s.recv?.close();
      local.current.micProducer = null;
      local.current.camProducer = null;
      sentPrefs.current.clear();
      if (session.current === s) session.current = null;
      setRemote(new Map());
      setSpeaking(new Set());
    };
  }, [media, live, socket, publishRemote, applyVideoPrefs, enqueue, ensureMicProducer, ensureCamProducer, stopCamera]);

  // ---------------------------------------------- API pública
  const setMic = useCallback(
    (on: boolean) =>
      enqueue('mic', async () => {
        desired.current.mic = on;
        setError(null);
        const l = local.current;
        if (!on) {
          setMicOn(false);
          if (l.micTrack) l.micTrack.enabled = false;
          const producer = l.micProducer;
          if (producer && !producer.paused) {
            producer.pause();
            await request(socket, 'media:producer-pause', { producerId: producer.id, paused: true }).catch(() => undefined);
          }
          return;
        }
        try {
          if (!l.micTrack) {
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: { noiseSuppression, echoCancellation: true, autoGainControl: true, channelCount: 1 },
            });
            const track = stream.getAudioTracks()[0];
            if (unmounted.current || !desired.current.mic) return track.stop();
            l.micTrack = track;
          }
          l.micTrack.enabled = true;
          const producer = l.micProducer;
          if (producer) {
            if (producer.paused) {
              await request(socket, 'media:producer-pause', { producerId: producer.id, paused: false });
              producer.resume();
            }
          } else {
            await ensureMicProducer();
          }
          setMicOn(true);
        } catch (err) {
          desired.current.mic = false;
          if (l.micTrack) l.micTrack.enabled = false;
          setMicOn(false);
          setError(describeError(err, 'microfone'));
        }
      }),
    [enqueue, ensureMicProducer, noiseSuppression, socket],
  );

  const setCam = useCallback(
    (on: boolean) =>
      enqueue('cam', async () => {
        desired.current.cam = on;
        setError(null);
        if (!on) return stopCamera();
        const l = local.current;
        try {
          if (!l.camTrack) {
            const stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO_CONSTRAINTS });
            const track = stream.getVideoTracks()[0];
            if (unmounted.current || !desired.current.cam) return track.stop();
            l.camTrack = track;
            setLocalVideo(track);
            setCamOn(true);
          }
          await ensureCamProducer();
        } catch (err) {
          desired.current.cam = false;
          stopCamera();
          setError(describeError(err, 'câmera'));
        }
      }),
    [enqueue, ensureCamProducer, stopCamera],
  );

  // Estado inicial vindo da antessala; ao sair da sala, solta câmera e microfone.
  useEffect(() => {
    unmounted.current = false;
    if (desired.current.cam) void setCam(true);
    if (desired.current.mic) void setMic(true);
    const timers = prefTimers.current;
    return () => {
      unmounted.current = true;
      timers.forEach(clearTimeout);
      local.current.micTrack?.stop();
      local.current.camTrack?.stop();
      local.current.micTrack = null;
      local.current.camTrack = null;
    };
    // Só na montagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    mode: media ? 'sfu' : 'preview',
    micOn,
    camOn,
    localVideo,
    remote,
    speaking,
    error,
    setMic,
    setCam,
  };
}
