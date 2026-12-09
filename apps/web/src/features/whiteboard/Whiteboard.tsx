import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Eye } from 'lucide-react';
import {
  BOARD_COLORS,
  BOARD_HEIGHT,
  BOARD_SIZES,
  BOARD_WIDTH,
  MAX_POINTS_PER_BATCH,
  type BoardTool,
  type StrokeStyle,
} from '@novera/shared';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { toast } from '../../components/Toaster';
import { cx } from '../../lib/cx';
import { useRoom } from '../classroom/RoomConnection';
import { useCanDraw, useRoomStore, useSelfRole } from '../classroom/roomStore';
import { BoardToolbar } from './BoardToolbar';
import { drawNameTag, drawStroke } from './renderer';
import s from './whiteboard.module.css';

const FLUSH_MS = 33; // ~30 lotes/s
const MIN_DISTANCE = 1; // unidades lógicas entre pontos
const round = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

interface ActiveStroke {
  id: string;
  pointerId: number;
  pending: number[];
  lastX: number;
  lastY: number;
  flushTimer: number | null;
}

export function Whiteboard() {
  const { socket, board, actions } = useRoom();
  const canDraw = useCanDraw();
  const role = useSelfRole();
  const selfId = useRoomStore((st) => st.selfId);
  const participants = useRoomStore((st) => st.participants);

  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState<string>(BOARD_COLORS[0].value);
  const [sizeIndex, setSizeIndex] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const committedRef = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef<number | null>(null);
  const fullRedraw = useRef(true);
  const active = useRef<ActiveStroke | null>(null);
  const myStrokes = useRef<string[]>([]);

  const style: StrokeStyle = { tool, color, size: BOARD_SIZES[tool][sizeIndex] };
  const styleRef = useRef(style);
  styleRef.current = style;
  const selfRef = useRef(selfId);
  selfRef.current = selfId;
  const namesRef = useRef<Record<string, string>>({});
  namesRef.current = Object.fromEntries(Object.values(participants).map((p) => [p.id, p.name.split(' ')[0]]));

  // ---------------- renderização ----------------
  const render = useCallback(() => {
    frame.current = null;
    const canvas = canvasRef.current;
    const committed = committedRef.current;
    if (!canvas || !committed || !canvas.width) return;
    const scale = canvas.width / BOARD_WIDTH;
    const dpr = canvas.width / Math.max(1, canvas.clientWidth);

    if (fullRedraw.current) {
      const cctx = committed.getContext('2d')!;
      cctx.clearRect(0, 0, committed.width, committed.height);
      for (const stroke of board.committed()) drawStroke(cctx, stroke, scale);
      fullRedraw.current = false;
    }

    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(committed, 0, 0);
    const live = board.inProgress();
    for (const stroke of live) drawStroke(ctx, stroke, scale);
    for (const stroke of live) {
      if (stroke.authorId === selfRef.current || stroke.points.length < 2) continue;
      const n = stroke.points.length;
      drawNameTag(ctx, stroke.points[n - 2] * scale, stroke.points[n - 1] * scale, namesRef.current[stroke.authorId] ?? '…', dpr);
    }
  }, [board]);

  const schedule = useCallback(() => {
    if (frame.current === null) frame.current = requestAnimationFrame(render);
  }, [render]);

  useEffect(
    () =>
      board.subscribe((change) => {
        if (change.type === 'reset') fullRedraw.current = true;
        else if (change.type === 'commit' && !fullRedraw.current && committedRef.current) {
          const committed = committedRef.current;
          drawStroke(committed.getContext('2d')!, change.stroke, committed.width / BOARD_WIDTH);
        }
        schedule();
      }),
    [board, schedule],
  );

  useEffect(() => () => void (frame.current !== null && cancelAnimationFrame(frame.current)), []);

  // Encaixa o quadro 16:9 na área disponível.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const w = Math.min(width, (height * BOARD_WIDTH) / BOARD_HEIGHT);
      setBox({ width: Math.floor(w), height: Math.floor((w * BOARD_HEIGHT) / BOARD_WIDTH) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !box.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    committedRef.current ??= document.createElement('canvas');
    committedRef.current.width = canvas.width;
    committedRef.current.height = canvas.height;
    fullRedraw.current = true;
    schedule();
  }, [box, schedule]);

  // ---------------- entrada (ponteiro/caneta/toque) ----------------
  const toBoard = (e: { clientX: number; clientY: number }): [number, number] => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return [
      clamp(((e.clientX - rect.left) / rect.width) * BOARD_WIDTH, BOARD_WIDTH),
      clamp(((e.clientY - rect.top) / rect.height) * BOARD_HEIGHT, BOARD_HEIGHT),
    ];
  };

  const flush = useCallback(
    (stroke: ActiveStroke) => {
      while (stroke.pending.length) {
        socket.emit('board:extend', { id: stroke.id, points: stroke.pending.splice(0, MAX_POINTS_PER_BATCH * 2) });
      }
    },
    [socket],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || !selfId || e.button !== 0 || active.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toBoard(e);
    const id = crypto.randomUUID();
    const st = styleRef.current;
    board.begin({ id, authorId: selfId, ...st, points: [round(x), round(y)], done: false });
    active.current = { id, pointerId: e.pointerId, pending: [], lastX: x, lastY: y, flushTimer: null };
    socket.emit('board:begin', { id, style: st, point: [round(x), round(y)] }, (res) => {
      if (res.ok) return;
      board.remove(id);
      if (active.current?.id === id) active.current = null;
      toast('danger', res.message ?? 'Não foi possível desenhar.');
    });
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = active.current;
    if (!stroke || e.pointerId !== stroke.pointerId) return;
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    const added: number[] = [];
    for (const sample of samples.length ? samples : [e.nativeEvent]) {
      const [x, y] = toBoard(sample);
      if (Math.hypot(x - stroke.lastX, y - stroke.lastY) < MIN_DISTANCE) continue;
      stroke.lastX = x;
      stroke.lastY = y;
      added.push(round(x), round(y));
    }
    if (!added.length) return;
    board.extend(stroke.id, added);
    stroke.pending.push(...added);
    stroke.flushTimer ??= window.setTimeout(() => {
      stroke.flushTimer = null;
      flush(stroke);
    }, FLUSH_MS);
  };

  const finish = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = active.current;
    if (!stroke || e.pointerId !== stroke.pointerId) return;
    if (stroke.flushTimer !== null) clearTimeout(stroke.flushTimer);
    flush(stroke);
    socket.emit('board:end', { id: stroke.id });
    board.end(stroke.id);
    myStrokes.current.push(stroke.id);
    active.current = null;
  };

  // Permissão revogada no meio de um traço: o servidor já o encerrou.
  useEffect(() => {
    if (!canDraw && active.current) {
      if (active.current.flushTimer !== null) clearTimeout(active.current.flushTimer);
      active.current = null;
    }
  }, [canDraw]);

  // ---------------- desfazer / limpar ----------------
  const undo = useCallback(async () => {
    while (myStrokes.current.length) {
      const id = myStrokes.current.pop()!;
      if (!board.has(id)) continue;
      if (await actions.removeStroke(id)) board.remove(id);
      return;
    }
  }, [actions, board]);

  useEffect(() => {
    if (!canDraw) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        void undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canDraw, undo]);

  const clear = async () => {
    setConfirmClear(false);
    if (await actions.clearBoard()) {
      board.clear();
      myStrokes.current = [];
    }
  };

  return (
    <div className={s.area} ref={containerRef}>
      <div className={s.board} style={{ width: box.width, height: box.height }}>
        <canvas
          ref={canvasRef}
          className={cx(s.canvas, canDraw && s.drawable, canDraw && tool === 'eraser' && s.erasing)}
          aria-label={canDraw ? 'Quadro interativo: desenhe com o mouse, caneta ou toque' : 'Quadro interativo (somente visualização)'}
          role="img"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        />

        {canDraw ? (
          <BoardToolbar
            tool={tool}
            onTool={setTool}
            color={color}
            onColor={(c) => {
              setColor(c);
              if (tool === 'eraser') setTool('pen');
            }}
            sizeIndex={sizeIndex}
            onSize={setSizeIndex}
            onUndo={undo}
            onClear={role === 'host' ? () => setConfirmClear(true) : undefined}
          />
        ) : (
          <div className={s.readonly} role="status">
            <Eye size={15} aria-hidden />
            Somente visualização · levante a mão para pedir o quadro
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Limpar o quadro?"
        confirmLabel="Limpar para todos"
        tone="danger"
        onConfirm={clear}
        onCancel={() => setConfirmClear(false)}
      >
        Todos os traços serão apagados para a turma inteira. Esta ação não pode ser desfeita.
      </ConfirmDialog>
    </div>
  );
}
