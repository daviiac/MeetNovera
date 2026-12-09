import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaGateway } from '../src/media/media-gateway';
import { LiveRoom, type RoomBroadcaster } from '../src/live/live-room';
import { RoomError } from '../src/live/room-error';

type Sent = { to: string; event: string; args: unknown[] };

function setup(opts: { max?: number } = {}) {
  const sent: Sent[] = [];
  const broadcast: RoomBroadcaster = {
    toRoom: (event, ...args) => void sent.push({ to: '*', event, args }),
    toRoomExcept: (except, event, ...args) => void sent.push({ to: `!${except}`, event, args }),
    toParticipant: (id, event, ...args) => void sent.push({ to: id, event, args }),
  };
  const media = {
    enabled: true,
    join: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined),
    muteMicrophone: vi.fn().mockResolvedValue(undefined),
    muteAllMicrophones: vi.fn().mockResolvedValue(undefined),
    setSourceAllowed: vi.fn().mockResolvedValue(undefined),
  } satisfies MediaGateway;
  const room = new LiveRoom(
    { code: 'ABCD-EFGH', title: 'Cálculo I', createdAt: new Date().toISOString(), scheduledFor: null, hostIdentity: null },
    { broadcast, media, maxParticipants: opts.max ?? 51, reconnectGraceMs: 60_000 },
  );
  room.assignInitialHost('prof');
  room.connect('prof', 'Profa. Ana');
  room.connect('aluno1', 'Bruno');
  room.connect('aluno2', 'Carla');
  sent.length = 0;
  const events = (name: string) => sent.filter((s) => s.event === name);
  return { room, sent, media, events };
}

const expectCode = (fn: () => void, code: RoomError['code']) => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(RoomError);
    expect((err as RoomError).code).toBe(code);
    return;
  }
  throw new Error(`esperava RoomError ${code}`);
};

const pen = { tool: 'pen' as const, color: '#1d0a37', size: 6 };

describe('quadro e permissões', () => {
  it('aluno sem permissão não desenha; anfitrião sempre desenha', () => {
    const { room, events } = setup();
    expectCode(() => room.beginStroke('aluno1', { id: 's1', style: pen, point: [10, 10] }), 'FORBIDDEN');
    room.beginStroke('prof', { id: 's2', style: pen, point: [10, 10] });
    expect(events('board:begin')).toHaveLength(1);
    expect(events('board:begin')[0].to).toBe('!prof');
  });

  it('concessão individual libera; revogação encerra o traço em andamento', () => {
    const { room, events } = setup();
    room.setBoardAccess('prof', 'aluno1', 'granted');
    room.beginStroke('aluno1', { id: 's1', style: pen, point: [10, 10] });
    room.extendStroke('aluno1', { id: 's1', points: [20, 20, 30, 30] });
    expect(room.board.get('s1')?.points).toEqual([10, 10, 20, 20, 30, 30]);

    room.setBoardAccess('prof', 'aluno1', 'revoked');
    expect(room.board.get('s1')?.done).toBe(true);
    expect(events('board:end').map((e) => e.args[0])).toContainEqual({ id: 's1' });
    // extensões após a revogação são ignoradas
    room.extendStroke('aluno1', { id: 's1', points: [40, 40] });
    expect(room.board.get('s1')?.points).toHaveLength(6);
  });

  it('quadro livre para todos zera exceções individuais', () => {
    const { room, events } = setup();
    room.setBoardAccess('prof', 'aluno1', 'revoked');
    room.setBoardOpenToAll('prof', true);
    expect(events('participants:updated')[0].args[0]).toEqual([{ id: 'aluno1', boardAccess: 'default' }]);
    room.beginStroke('aluno1', { id: 's1', style: pen, point: [1, 1] });
    room.beginStroke('aluno2', { id: 's2', style: pen, point: [1, 1] });
    expect(room.board.size).toBe(2);
  });

  it('pontos fora do quadro são limitados às bordas', () => {
    const { room } = setup();
    room.beginStroke('prof', { id: 's1', style: pen, point: [-50, 2000] });
    room.extendStroke('prof', { id: 's1', points: [99999, -1] });
    expect(room.board.get('s1')?.points).toEqual([0, 900, 1600, 0]);
  });

  it('aluno desfaz só os próprios traços; anfitrião remove qualquer um e limpa', () => {
    const { room } = setup();
    room.setBoardOpenToAll('prof', true);
    room.beginStroke('aluno1', { id: 'a', style: pen, point: [1, 1] });
    room.endStroke('aluno1', 'a');
    expectCode(() => room.removeStroke('aluno2', 'a'), 'FORBIDDEN');
    room.removeStroke('aluno1', 'a');
    room.beginStroke('aluno2', { id: 'b', style: pen, point: [1, 1] });
    expectCode(() => room.clearBoard('aluno2'), 'FORBIDDEN');
    room.clearBoard('prof');
    expect(room.board.size).toBe(0);
  });

  it('snapshot traz traços concluídos (ordem de conclusão) e depois os em andamento', () => {
    const { room } = setup();
    room.beginStroke('prof', { id: 'primeiro', style: pen, point: [1, 1] });
    room.beginStroke('prof', { id: 'segundo', style: pen, point: [1, 1] });
    room.endStroke('prof', 'segundo');
    expect(room.snapshot('aluno1').board.strokes.map((s) => s.id)).toEqual(['segundo', 'primeiro']);
  });
});

describe('mãos levantadas', () => {
  it('fila por ordem de chegada; anfitrião chama e o aluno é avisado', () => {
    const { room, events } = setup();
    room.raiseHand('aluno2');
    room.raiseHand('aluno1');
    const snap = room.snapshot('prof').participants.filter((p) => p.handRaisedAt).sort((a, b) => a.handRaisedAt! - b.handRaisedAt!);
    expect(snap.map((p) => p.id)).toEqual(['aluno2', 'aluno1']);

    room.callHand('prof', 'aluno2');
    expect(events('hand:called')[0]).toMatchObject({ to: 'aluno2', args: [{ by: 'Profa. Ana' }] });
    expectCode(() => room.callHand('aluno1', 'aluno2'), 'FORBIDDEN');
  });

  it('anfitrião não levanta a mão; baixar todas', () => {
    const { room } = setup();
    expectCode(() => room.raiseHand('prof'), 'FORBIDDEN');
    room.raiseHand('aluno1');
    room.raiseHand('aluno2');
    room.lowerAllHands('prof');
    expect(room.snapshot('prof').participants.every((p) => p.handRaisedAt === null)).toBe(true);
  });
});

describe('moderação', () => {
  it('silenciar todos: estado, evento para a turma e imposição no SFU', () => {
    const { room, events, media } = setup();
    room.setMediaState('aluno1', { mic: true, cam: true });
    room.setMediaState('prof', { mic: true, cam: true });
    room.muteAll('prof');
    const snap = room.snapshot('prof').participants;
    expect(snap.find((p) => p.id === 'aluno1')?.mic).toBe(false);
    expect(snap.find((p) => p.id === 'prof')?.mic).toBe(true);
    expect(events('mod:force-mute')[0].to).toBe('!prof');
    expect(media.muteAllMicrophones).toHaveBeenCalledWith('ABCD-EFGH', 'prof');
  });

  it('bloquear vídeo desliga a câmera e impede religar', () => {
    const { room, media } = setup();
    room.setMediaState('aluno1', { mic: false, cam: true });
    room.setVideoBlocked('prof', 'aluno1', true);
    expect(media.setSourceAllowed).toHaveBeenCalledWith('ABCD-EFGH', 'aluno1', 'camera', false);
    room.setMediaState('aluno1', { mic: false, cam: true });
    expect(room.snapshot('x').participants.find((p) => p.id === 'aluno1')?.cam).toBe(false);
    expectCode(() => room.setVideoBlocked('prof', 'prof', true), 'INVALID');
  });

  it('bloqueio de câmeras da turma vale para quem entra depois', () => {
    const { room } = setup();
    room.setCamerasLocked('prof', true);
    room.connect('aluno3', 'Davi');
    expect(room.canPublish('aluno3', 'camera')).toBe(false);
    expect(room.canPublish('aluno3', 'mic')).toBe(true);
    expect(room.canPublish('prof', 'camera')).toBe(true);
  });

  it('alunos ligam o microfone à vontade até o anfitrião bloquear; só ele libera', () => {
    const { room, media, events } = setup();
    room.setMediaState('aluno1', { mic: true, cam: false });
    expect(room.snapshot('x').participants.find((p) => p.id === 'aluno1')?.mic).toBe(true);

    room.setMicBlocked('prof', 'aluno1', true);
    expect(media.setSourceAllowed).toHaveBeenCalledWith('ABCD-EFGH', 'aluno1', 'mic', false);
    expect(events('participant:updated').at(-1)?.args[0]).toEqual({ id: 'aluno1', micBlocked: true, mic: false });
    expect(events('notice').at(-1)).toMatchObject({ to: 'aluno1', args: [{ message: 'O anfitrião bloqueou seu microfone.' }] });
    expect(room.canPublish('aluno1', 'mic')).toBe(false);
    // Religar por conta própria não passa (nem no estado da sala, nem no SFU).
    room.setMediaState('aluno1', { mic: true, cam: false });
    expect(room.snapshot('x').participants.find((p) => p.id === 'aluno1')?.mic).toBe(false);
    expectCode(() => room.setMicBlocked('aluno2', 'aluno1', false), 'FORBIDDEN');
    expectCode(() => room.setMicBlocked('prof', 'prof', true), 'INVALID');

    room.setMicBlocked('prof', 'aluno1', false);
    expect(room.canPublish('aluno1', 'mic')).toBe(true);
    room.setMediaState('aluno1', { mic: true, cam: false });
    expect(room.snapshot('x').participants.find((p) => p.id === 'aluno1')?.mic).toBe(true);
  });

  it('chamar quem levantou a mão libera o microfone dele, se estava bloqueado', () => {
    const { room, media } = setup();
    room.setMicsLocked('prof', true);
    room.raiseHand('aluno1');
    room.callHand('prof', 'aluno1');
    expect(room.canPublish('aluno1', 'mic')).toBe(true);
    expect(room.canPublish('aluno2', 'mic')).toBe(false);
    expect(media.setSourceAllowed).toHaveBeenCalledWith('ABCD-EFGH', 'aluno1', 'mic', true);
  });

  it('bloqueio de microfones da turma vale para quem entra depois, mas não para o anfitrião', () => {
    const { room, media, events } = setup();
    room.setMediaState('aluno1', { mic: true, cam: false });
    room.setMediaState('prof', { mic: true, cam: false });
    room.setMicsLocked('prof', true);
    expect(room.roomState().micsLocked).toBe(true);
    expect(events('participants:updated').at(-1)?.args[0]).toEqual(
      expect.arrayContaining([{ id: 'aluno1', micBlocked: true, mic: false }]),
    );
    expect(media.setSourceAllowed).toHaveBeenCalledWith('ABCD-EFGH', 'aluno2', 'mic', false);
    expect(media.setSourceAllowed).not.toHaveBeenCalledWith('ABCD-EFGH', 'prof', 'mic', false);
    room.connect('aluno3', 'Davi');
    expect(room.canPublish('aluno3', 'mic')).toBe(false);
    expect(room.canPublish('prof', 'mic')).toBe(true);
    expect(room.snapshot('x').participants.find((p) => p.id === 'prof')?.mic).toBe(true);

    room.setMicsLocked('prof', false);
    expect(room.canPublish('aluno3', 'mic')).toBe(true);
  });

  it('aluno não modera', () => {
    const { room } = setup();
    expectCode(() => room.muteAll('aluno1'), 'FORBIDDEN');
    expectCode(() => room.setStage('aluno1', 'board'), 'FORBIDDEN');
    expectCode(() => room.setMicsLocked('aluno1', true), 'FORBIDDEN');
    expectCode(() => room.setCamerasLocked('aluno1', true), 'FORBIDDEN');
    expectCode(() => room.setBoardOpenToAll('aluno1', true), 'FORBIDDEN');
    expectCode(() => room.callHand('aluno1', 'aluno2'), 'FORBIDDEN');
  });
});

describe('anfitrião fixo', () => {
  it('só quem criou a sala é anfitrião, mesmo depois de cair e voltar', () => {
    vi.useFakeTimers();
    const { room } = setup();
    room.assignInitialHost('aluno1'); // não sobrescreve
    expect(room.roomState().hostId).toBe('prof');
    room.disconnect('prof');
    expectCode(() => room.muteAll('aluno1'), 'FORBIDDEN');
    room.connect('prof', 'Profa. Ana');
    expect(room.roomState().hostId).toBe('prof');
    room.muteAll('prof');
    vi.useRealTimers();
  });
});

describe('presença e limites', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reconexão dentro da carência mantém mão e permissões', () => {
    const { room } = setup();
    room.setBoardAccess('prof', 'aluno1', 'granted');
    room.raiseHand('aluno1');
    room.disconnect('aluno1');
    vi.advanceTimersByTime(30_000);
    room.connect('aluno1', 'Bruno');
    const p = room.snapshot('aluno1').participants.find((x) => x.id === 'aluno1')!;
    expect(p).toMatchObject({ connected: true, boardAccess: 'granted' });
    expect(p.handRaisedAt).not.toBeNull();
  });

  it('remove após a carência', () => {
    const { room, events } = setup();
    room.disconnect('aluno1');
    vi.advanceTimersByTime(60_001);
    expect(events('participant:left')[0].args[0]).toEqual({ id: 'aluno1' });
    expect(room.canAdmit('aluno1')).toBe(true);
  });

  it('respeita o limite de participantes', () => {
    const { room } = setup({ max: 3 });
    expect(room.canAdmit('novo')).toBe(false);
    expect(room.canAdmit('aluno1')).toBe(true);
    expectCode(() => room.connect('novo', 'Novo'), 'LIMIT_REACHED');
  });
});
