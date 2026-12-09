import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  CreateRoomResponse,
  JoinRoomResponse,
  RoomSnapshot,
  ServerToClientEvents,
} from '@novera/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let baseUrl = '';
let close: () => Promise<void>;
const sockets: Client[] = [];

beforeAll(async () => {
  const { app } = await buildApp(loadConfig({ NODE_ENV: 'test' }));
  await app.listen({ port: 0, host: '127.0.0.1' });
  baseUrl = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  close = () => app.close();
});

afterAll(async () => {
  sockets.forEach((s) => s.disconnect());
  await close();
});

async function post<T>(path: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(baseUrl + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: (await res.json()) as T };
}

async function join(code: string, name: string, hostKey?: string) {
  const { data } = await post<JoinRoomResponse>(`/api/rooms/${code}/join`, { name, clientId: randomUUID(), hostKey });
  const socket: Client = connect(baseUrl, { transports: ['websocket'], auth: { token: data.sessionToken }, forceNew: true });
  sockets.push(socket);
  const snapshot = await new Promise<RoomSnapshot>((resolve) => socket.once('room:snapshot', resolve));
  return { socket, snapshot, id: data.participantId };
}

const ack = (fn: (cb: (r: AckResult) => void) => void) => new Promise<AckResult>((resolve) => fn(resolve));
const next = <E extends keyof ServerToClientEvents>(s: Client, event: E) =>
  new Promise<Parameters<ServerToClientEvents[E]>>((resolve) => s.once(event, ((...args: never[]) => resolve(args as never)) as never));

describe('fluxo realtime ponta a ponta', () => {
  it('cria sala, reconhece anfitrião, sincroniza quadro e aplica permissões', async () => {
    const created = await post<CreateRoomResponse>('/api/rooms', { title: 'Física 2' });
    expect(created.status).toBe(201);
    const { code, hostKey } = created.data;

    const prof = await join(code, 'Profa. Ana', hostKey);
    expect(prof.snapshot.room.hostId).toBe(prof.id);

    // segunda pessoa com a mesma chave NÃO vira anfitriã (uso único)
    const aluno = await join(code, 'Bruno', hostKey);
    expect(aluno.snapshot.room.hostId).toBe(prof.id);

    // sem permissão, o servidor recusa
    const denied = await ack((cb) =>
      aluno.socket.emit('board:begin', { id: 'x1', style: { tool: 'pen', color: '#1d0a37', size: 6 }, point: [5, 5] }, cb),
    );
    expect(denied).toMatchObject({ ok: false, error: 'FORBIDDEN' });

    // professor libera; aluno desenha; professor recebe os pontos
    const granted = next(aluno.socket, 'participant:updated');
    expect(await ack((cb) => prof.socket.emit('board:access', { participantId: aluno.id, access: 'granted' }, cb))).toEqual({ ok: true });
    expect((await granted)[0]).toMatchObject({ id: aluno.id, boardAccess: 'granted' });

    const begun = next(prof.socket, 'board:begin');
    const extended = next(prof.socket, 'board:extend');
    expect(
      await ack((cb) => aluno.socket.emit('board:begin', { id: 'x2', style: { tool: 'pen', color: '#1d0a37', size: 6 }, point: [5, 5] }, cb)),
    ).toEqual({ ok: true });
    aluno.socket.emit('board:extend', { id: 'x2', points: [10, 10, 20, 20] });
    expect((await begun)[0]).toMatchObject({ id: 'x2', authorId: aluno.id });
    expect((await extended)[0]).toEqual({ id: 'x2', points: [10, 10, 20, 20] });

    // quem entra depois recebe o traço no snapshot
    const atrasada = await join(code, 'Carla');
    expect(atrasada.snapshot.board.strokes.map((s) => s.id)).toContain('x2');

    // mão levantada → professor chama → aluno é avisado
    const called = next(aluno.socket, 'hand:called');
    expect(await ack((cb) => aluno.socket.emit('hand:raise', cb))).toEqual({ ok: true });
    expect(await ack((cb) => prof.socket.emit('hand:call', { participantId: aluno.id }, cb))).toEqual({ ok: true });
    expect((await called)[0]).toEqual({ by: 'Profa. Ana' });

    // silenciar todos chega aos alunos, não ao professor
    const muted = next(atrasada.socket, 'mod:force-mute');
    expect(await ack((cb) => prof.socket.emit('mod:mute-all', cb))).toEqual({ ok: true });
    expect((await muted)[0]).toEqual({ by: 'Profa. Ana' });

    // bloquear microfone: só o anfitrião; o aluno é avisado e não religa
    const micNotice = next(aluno.socket, 'notice');
    expect(await ack((cb) => aluno.socket.emit('mod:mic-block', { participantId: atrasada.id, blocked: true }, cb))).toMatchObject({
      ok: false,
      error: 'FORBIDDEN',
    });
    expect(await ack((cb) => prof.socket.emit('mod:mic-block', { participantId: aluno.id, blocked: true }, cb))).toEqual({ ok: true });
    expect((await micNotice)[0]).toMatchObject({ message: 'O anfitrião bloqueou seu microfone.' });
    const allLocked = next(atrasada.socket, 'room:updated');
    expect(await ack((cb) => prof.socket.emit('mod:mic-block-all', { blocked: true }, cb))).toEqual({ ok: true });
    expect((await allLocked)[0]).toEqual({ micsLocked: true });

    // não existe transferência de anfitrião: o servidor ignora o pedido e o papel continua com quem criou a sala
    const loose = prof.socket as unknown as { emit: (...args: unknown[]) => void };
    const reply = await Promise.race([
      new Promise((resolve) => loose.emit('mod:transfer-host', { participantId: aluno.id }, resolve)),
      new Promise((resolve) => setTimeout(() => resolve('sem resposta'), 300)),
    ]);
    expect(reply).toBe('sem resposta');
    const depois = await join(code, 'Edu');
    expect(depois.snapshot.room.hostId).toBe(prof.id);
  });

  it('rejeita payload inválido e sala inexistente', async () => {
    const { data } = await post<CreateRoomResponse>('/api/rooms', {});
    const prof = await join(data.code, 'Prof', data.hostKey);
    const bad = await ack((cb) => prof.socket.emit('board:begin', { id: '../x', style: { tool: 'laser' }, point: [1] } as never, cb));
    expect(bad).toMatchObject({ ok: false, error: 'INVALID' });

    const missing = await post('/api/rooms/ZZZZ-ZZZZ/join', { name: 'x', clientId: randomUUID() });
    expect(missing.status).toBe(404);
  });

  it('nova aba com a mesma identidade substitui a anterior', async () => {
    const { data } = await post<CreateRoomResponse>('/api/rooms', {});
    const clientId = randomUUID();
    const first = await post<JoinRoomResponse>(`/api/rooms/${data.code}/join`, { name: 'Ana', clientId });
    const a: Client = connect(baseUrl, { transports: ['websocket'], auth: { token: first.data.sessionToken }, forceNew: true });
    sockets.push(a);
    await next(a, 'room:snapshot');
    const replaced = next(a, 'session:replaced');
    const b: Client = connect(baseUrl, { transports: ['websocket'], auth: { token: first.data.sessionToken }, forceNew: true });
    sockets.push(b);
    const bSnapshot = next(b, 'room:snapshot');
    await replaced;
    const snap = (await bSnapshot)[0];
    expect(snap.participants.filter((p) => p.connected)).toHaveLength(1);
  });
});
