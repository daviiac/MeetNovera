import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { roleOf } from '@novera/shared';
import type { ClassroomMedia } from '../media/useClassroomMedia';
import { Whiteboard } from '../whiteboard/Whiteboard';
import { bestGrid, pageCapacity } from './gridLayout';
import { ParticipantTile, type TileModel } from './ParticipantTile';
import { useHandQueue, useParticipantList, useRoomStore, useSelfRole } from './roomStore';
import s from './stage.module.css';

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.floor(width), height: Math.floor(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * Ordem estável (sem "pular" tiles quando alguém fala): anfitrião, você,
 * câmeras ligadas e depois ordem de entrada. Quem fala ganha o anel de destaque.
 */
function useTiles(media: ClassroomMedia): TileModel[] {
  const participants = useParticipantList();
  const hostId = useRoomStore((st) => st.room?.hostId ?? null);
  const selfId = useRoomStore((st) => st.selfId);
  const role = useSelfRole();
  const queue = useHandQueue();

  return useMemo(() => {
    const positions = new Map(queue.map((p, i) => [p.id, i + 1]));
    const rank = (id: string, cam: boolean) => (id === hostId ? 0 : id === selfId ? 1 : cam ? 2 : 3);
    return [...participants]
      .sort((a, b) => rank(a.id, a.cam) - rank(b.id, b.cam) || a.joinedAt - b.joinedAt)
      .map((p) => ({
        participant: p,
        isHost: roleOf(p.id, hostId) === 'host',
        isSelf: p.id === selfId,
        video: p.id === selfId ? media.localVideo : (media.remote.get(p.id)?.video ?? null),
        onVideoView: p.id === selfId ? undefined : media.remote.get(p.id)?.setView,
        speaking: media.speaking.has(p.id) && p.mic,
        handPosition: role === 'host' ? (positions.get(p.id) ?? null) : null,
      }));
  }, [participants, hostId, selfId, role, queue, media.localVideo, media.remote, media.speaking]);
}

function VideoGrid({ tiles }: { tiles: TileModel[] }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const [page, setPage] = useState(0);
  const narrow = size.width < 640;
  const capacity = size.width ? pageCapacity(size.width, size.height - 44, { minTileWidth: narrow ? 150 : 200, max: narrow ? 9 : 25 }) : 1;
  const pages = Math.max(1, Math.ceil(tiles.length / capacity));
  const current = Math.min(page, pages - 1);
  const visible = tiles.slice(current * capacity, current * capacity + capacity);
  const layout = bestGrid(visible.length, size.width, size.height - (pages > 1 ? 44 : 0));

  return (
    <div ref={ref} className={s.gridArea}>
      <div
        className={s.grid}
        style={{ gridTemplateColumns: `repeat(${layout.cols}, ${layout.tileWidth}px)`, gridAutoRows: `${layout.tileHeight}px` }}
      >
        {visible.map((tile) => (
          <ParticipantTile key={tile.participant.id} tile={tile} />
        ))}
      </div>
      {pages > 1 && (
        <nav className={s.pager} aria-label="Páginas de participantes">
          <button onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Página anterior">
            <ChevronLeft size={18} />
          </button>
          <span>
            {current + 1} / {pages}
          </span>
          <button onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Próxima página">
            <ChevronRight size={18} />
          </button>
        </nav>
      )}
    </div>
  );
}

/** Quadro em destaque + faixa vertical de vídeos (usa a sobra lateral do 16:9). */
function BoardStage({ tiles }: { tiles: TileModel[] }) {
  return (
    <div className={s.boardStage}>
      <Whiteboard />
      <aside className={s.filmstrip} aria-label="Participantes">
        {tiles.map((tile) => (
          <ParticipantTile key={tile.participant.id} tile={tile} compact />
        ))}
      </aside>
    </div>
  );
}

export function Stage({ media }: { media: ClassroomMedia }) {
  const stage = useRoomStore((st) => st.room?.stage ?? 'videos');
  const tiles = useTiles(media);
  return stage === 'board' ? <BoardStage tiles={tiles} /> : <VideoGrid tiles={tiles} />;
}
