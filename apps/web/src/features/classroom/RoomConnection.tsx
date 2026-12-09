import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, AckResult, ClientToServerEvents, ServerToClientEvents, StageMode } from '@novera/shared';
import { toast } from '../../components/Toaster';
import { SERVER_ORIGIN } from '../../lib/server-url';
import { BoardModel } from '../whiteboard/boardModel';
import { useRoomStore } from './roomStore';

export type RoomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Envia um evento com confirmação e transforma recusas em aviso visível. */
function withAck(send: (ack: Ack) => void, success?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      toast('warning', 'O servidor demorou a responder. Tente novamente.');
      resolve(false);
    }, 8000);
    send((result: AckResult) => {
      clearTimeout(timer);
      if (result.ok) {
        if (success) toast('success', success);
      } else {
        toast(result.error === 'RATE_LIMITED' ? 'warning' : 'danger', result.message ?? 'Ação não permitida.');
      }
      resolve(result.ok);
    });
  });
}

function createActions(socket: RoomSocket) {
  return {
    reportMedia: (mic: boolean, cam: boolean) => socket.emit('media:state', { mic, cam }),

    raiseHand: () => withAck((a) => socket.emit('hand:raise', a)),
    lowerHand: () => withAck((a) => socket.emit('hand:lower', a)),
    callHand: (participantId: string) => withAck((a) => socket.emit('hand:call', { participantId }, a)),
    dismissHand: (participantId: string) => withAck((a) => socket.emit('hand:dismiss', { participantId }, a)),
    lowerAllHands: () => withAck((a) => socket.emit('hand:lower-all', a), 'Todas as mãos foram baixadas.'),

    setStage: (mode: StageMode) => withAck((a) => socket.emit('stage:set', { mode }, a)),
    setBoardAccess: (participantId: string, access: 'granted' | 'revoked') =>
      withAck((a) => socket.emit('board:access', { participantId, access }, a)),
    setBoardOpenToAll: (open: boolean) => withAck((a) => socket.emit('board:open-all', { open }, a)),
    clearBoard: () => withAck((a) => socket.emit('board:clear', a)),
    removeStroke: (id: string) => withAck((a) => socket.emit('board:remove', { id }, a)),

    muteAll: () => withAck((a) => socket.emit('mod:mute-all', a), 'Todos os microfones foram silenciados.'),
    mute: (participantId: string) => withAck((a) => socket.emit('mod:mute', { participantId }, a)),
    setVideoBlocked: (participantId: string, blocked: boolean) =>
      withAck((a) => socket.emit('mod:video-block', { participantId, blocked }, a)),
    setCamerasLocked: (blocked: boolean) =>
      withAck(
        (a) => socket.emit('mod:video-block-all', { blocked }, a),
        blocked ? 'Câmeras da turma bloqueadas.' : 'Câmeras da turma liberadas.',
      ),
    setMicBlocked: (participantId: string, blocked: boolean) =>
      withAck((a) => socket.emit('mod:mic-block', { participantId, blocked }, a)),
    setMicsLocked: (blocked: boolean) =>
      withAck(
        (a) => socket.emit('mod:mic-block-all', { blocked }, a),
        blocked ? 'Microfones da turma bloqueados.' : 'Microfones da turma liberados.',
      ),
  };
}

export type RoomActions = ReturnType<typeof createActions>;

interface RoomContextValue {
  socket: RoomSocket;
  board: BoardModel;
  actions: RoomActions;
}

const RoomContext = createContext<RoomContextValue | null>(null);

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('useRoom fora de <RoomConnection>');
  return ctx;
}

interface RoomConnectionProps {
  sessionToken: string;
  /** Saída forçada (sessão substituída, expirada, sala cheia...). */
  onEnded: (reason: string) => void;
  children: ReactNode;
}

/** Abre o canal de aplicação e espelha os eventos no store e no quadro. */
export function RoomConnection({ sessionToken, onEnded, children }: RoomConnectionProps) {
  const [value] = useState<RoomContextValue>(() => {
    // Sem endereço próprio, conecta no mesmo endereço do site.
    const socket: RoomSocket = io(SERVER_ORIGIN || undefined, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: { token: sessionToken },
      autoConnect: false,
      reconnectionDelayMax: 5000,
    });
    return { socket, board: new BoardModel(), actions: createActions(socket) };
  });
  // Ref: o callback do pai pode mudar sem derrubar a conexão.
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  useEffect(() => {
    const { socket, board } = value;
    const store = useRoomStore.getState;
    let ended = false;
    const end = (reason: string) => {
      if (ended) return;
      ended = true;
      onEndedRef.current(reason);
    };

    socket.on('room:snapshot', (snapshot) => {
      store().applySnapshot(snapshot);
      board.load(snapshot.board.strokes);
    });
    socket.on('room:updated', (patch) => store().patchRoom(patch));
    socket.on('participant:joined', (p) => store().upsertParticipant(p));
    socket.on('participant:updated', (patch) => store().patchParticipants([patch]));
    socket.on('participants:updated', (patches) => store().patchParticipants(patches));
    socket.on('participant:left', ({ id }) => store().removeParticipant(id));

    socket.on('board:begin', ({ id, authorId, style, point }) =>
      board.begin({ id, authorId, ...style, points: [point[0], point[1]], done: false }),
    );
    socket.on('board:extend', ({ id, points }) => board.extend(id, points));
    socket.on('board:end', ({ id }) => board.end(id));
    socket.on('board:remove', ({ id }) => board.remove(id));
    socket.on('board:clear', () => board.clear());

    socket.on('notice', (n) => toast(n.tone, n.message));
    socket.on('hand:called', ({ by }) => toast('success', `${by} chamou você. Pode falar!`));
    socket.on('session:replaced', () => end('Esta sessão foi aberta em outra aba ou dispositivo.'));

    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') end('Você foi desconectado da sala.');
      else if (reason !== 'io client disconnect') store().setStatus('reconnecting');
    });
    socket.on('connect_error', (err) => {
      if (err.message === 'UNAUTHORIZED') end('Sua sessão expirou ou a sala foi encerrada. Entre novamente.');
      else store().setStatus('reconnecting');
    });

    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      store().reset();
    };
  }, [value]);

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}
