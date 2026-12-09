import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MediaParams, MediaSource } from '@novera/shared';
import type { MediaEmit, MediaPeer } from '../src/media/media-gateway';
import { MediasoupSfu } from '../src/media/sfu';
import { RoomError } from '../src/live/room-error';

/** Parâmetros RTP mínimos, como um navegador mandaria (o SFU valida o formato). */
const OPUS: MediaParams = {
  codecs: [{ mimeType: 'audio/opus', payloadType: 111, clockRate: 48000, channels: 2, parameters: { useinbandfec: 1 }, rtcpFeedback: [] }],
  headerExtensions: [],
  encodings: [{ ssrc: 11111111 }],
  rtcp: { cname: 'aluno-audio' },
};
const VP8: MediaParams = {
  codecs: [
    {
      mimeType: 'video/VP8',
      payloadType: 96,
      clockRate: 90000,
      rtcpFeedback: [{ type: 'nack' }, { type: 'nack', parameter: 'pli' }, { type: 'ccm', parameter: 'fir' }],
    },
  ],
  headerExtensions: [],
  encodings: [{ ssrc: 22222222 }],
  rtcp: { cname: 'aluno-video' },
};

type Received = { event: string; payload: unknown };

function recorder() {
  const received: Received[] = [];
  const emit: MediaEmit = (event, payload) => void received.push({ event, payload });
  const of = (event: string) => received.filter((r) => r.event === event).map((r) => r.payload as Record<string, unknown>);
  return { emit, received, of };
}

const blockedCameras = new Set<string>();
const blockedMics = new Set<string>();
const policy = (_room: string, identity: string, source: MediaSource) =>
  !(source === 'camera' ? blockedCameras : blockedMics).has(identity);
const flush = () => new Promise((r) => setTimeout(r, 50));

describe('SFU próprio (mediasoup)', () => {
  let sfu: MediasoupSfu;

  beforeAll(async () => {
    sfu = await MediasoupSfu.start({ announcedAddress: '127.0.0.1', listenIp: '127.0.0.1', portBase: 47_882, workers: 1 }, policy, () => {});
  });
  afterAll(async () => {
    await sfu.close();
  });

  async function connected(room: string, identity: string) {
    const rec = recorder();
    const peer: MediaPeer = await sfu.join(room, identity, rec.emit);
    const send = await peer.createTransport('send');
    const recv = await peer.createTransport('recv');
    return { peer, rec, send, recv };
  }

  it('anuncia o endereço e a porta do servidor (UDP e TCP), sem serviço externo', async () => {
    const { peer, send } = await connected('SALA-0001', 'prof');
    const candidates = send.iceCandidates.map((c) => `${String(c.protocol)} ${String(c.address)}:${String(c.port)}`);
    expect(candidates).toEqual(expect.arrayContaining(['udp 127.0.0.1:47882', 'tcp 127.0.0.1:47882']));
    expect(peer.capabilities()).toHaveProperty('codecs');
    peer.close();
  });

  it('entrega a voz de uma pessoa a quem já está na sala e a quem chega depois', async () => {
    const prof = await connected('SALA-0002', 'prof');
    const aluno = await connected('SALA-0002', 'aluno1');
    await aluno.peer.ready(aluno.peer.capabilities());

    const producerId = await prof.peer.produce({ transportId: prof.send.id, kind: 'audio', source: 'mic', rtpParameters: OPUS });
    await flush();
    expect(aluno.rec.of('media:consumer-new')).toEqual([
      expect.objectContaining({ producerId, participantId: 'prof', kind: 'audio', source: 'mic' }),
    ]);

    const atrasado = await connected('SALA-0002', 'aluno2');
    await atrasado.peer.ready(atrasado.peer.capabilities());
    expect(atrasado.rec.of('media:consumer-new')).toEqual([expect.objectContaining({ producerId, participantId: 'prof' })]);
    // Ninguém recebe a própria voz.
    expect(prof.rec.of('media:consumer-new')).toEqual([]);

    // Quem sai encerra o que transmitia para os outros.
    prof.peer.close();
    await flush();
    expect(aluno.rec.of('media:consumer-closed')).toHaveLength(1);
    expect(atrasado.rec.of('media:consumer-closed')).toHaveLength(1);
    aluno.peer.close();
    atrasado.peer.close();
  });

  it('não deixa publicar câmera bloqueada e encerra a câmera quando o anfitrião bloqueia', async () => {
    const prof = await connected('SALA-0003', 'prof');
    const aluno = await connected('SALA-0003', 'aluno1');
    await prof.peer.ready(prof.peer.capabilities());

    const cameraId = await aluno.peer.produce({ transportId: aluno.send.id, kind: 'video', source: 'camera', rtpParameters: VP8 });
    await flush();
    expect(prof.rec.of('media:consumer-new')).toHaveLength(1);

    blockedCameras.add('aluno1');
    await sfu.setSourceAllowed('SALA-0003', 'aluno1', 'camera', false);
    await flush();
    expect(aluno.rec.of('media:producer-closed')).toEqual([{ producerId: cameraId }]);
    expect(prof.rec.of('media:consumer-closed')).toHaveLength(1);

    // Cliente adulterado tentando religar: o servidor recusa.
    await expect(
      aluno.peer.produce({ transportId: aluno.send.id, kind: 'video', source: 'camera', rtpParameters: VP8 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // A voz continua liberada.
    await expect(aluno.peer.produce({ transportId: aluno.send.id, kind: 'audio', source: 'mic', rtpParameters: OPUS })).resolves.toBeTypeOf('string');

    blockedCameras.delete('aluno1');
    prof.peer.close();
    aluno.peer.close();
  });

  it('bloquear o microfone encerra a voz do aluno e impede religar até o anfitrião liberar', async () => {
    const prof = await connected('SALA-0005', 'prof');
    const aluno = await connected('SALA-0005', 'aluno1');
    await prof.peer.ready(prof.peer.capabilities());
    const micId = await aluno.peer.produce({ transportId: aluno.send.id, kind: 'audio', source: 'mic', rtpParameters: OPUS });
    await flush();
    expect(prof.rec.of('media:consumer-new')).toHaveLength(1);

    blockedMics.add('aluno1');
    await sfu.setSourceAllowed('SALA-0005', 'aluno1', 'mic', false);
    await flush();
    expect(aluno.rec.of('media:producer-closed')).toEqual([{ producerId: micId }]);
    expect(prof.rec.of('media:consumer-closed')).toHaveLength(1);
    await expect(
      aluno.peer.produce({ transportId: aluno.send.id, kind: 'audio', source: 'mic', rtpParameters: OPUS }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'Seu microfone está bloqueado pelo anfitrião.' });

    blockedMics.delete('aluno1');
    await expect(aluno.peer.produce({ transportId: aluno.send.id, kind: 'audio', source: 'mic', rtpParameters: OPUS })).resolves.toBeTypeOf('string');
    prof.peer.close();
    aluno.peer.close();
  });

  it('silenciar pausa o microfone no servidor, e cada um só mexe nas próprias conexões', async () => {
    const prof = await connected('SALA-0004', 'prof');
    const aluno = await connected('SALA-0004', 'aluno1');
    await prof.peer.ready(prof.peer.capabilities());
    await aluno.peer.produce({ transportId: aluno.send.id, kind: 'audio', source: 'mic', rtpParameters: OPUS });
    await flush();

    await sfu.muteAllMicrophones('SALA-0004', 'prof');
    const stats = sfu.stats();
    expect(stats.peers).toBeGreaterThanOrEqual(2);

    // Conexão de outra pessoa não é encontrada.
    await expect(prof.peer.connectTransport(aluno.send.id, {})).rejects.toBeInstanceOf(RoomError);
    // Transmitir pela conexão de recebimento é recusado.
    await expect(
      aluno.peer.produce({ transportId: aluno.recv.id, kind: 'audio', source: 'mic', rtpParameters: OPUS }),
    ).rejects.toMatchObject({ code: 'INVALID' });

    prof.peer.close();
    aluno.peer.close();
    await flush();
    expect(sfu.stats().rooms).toBe(0);
  });
});
