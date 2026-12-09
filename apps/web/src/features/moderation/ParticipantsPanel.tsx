import { useMemo, useState } from 'react';
import { Crown, Hand, Lock, Mic, MicOff, PenLine, PenOff, Search, UserPlus, Video, VideoOff } from 'lucide-react';
import { canDraw, type ParticipantState } from '@novera/shared';
import { Avatar } from '../../components/Brand';
import { Button } from '../../components/Button';
import { Switch } from '../../components/Switch';
import { cx } from '../../lib/cx';
import { useRoom } from '../classroom/RoomConnection';
import { useParticipantList, useRoomStore, useSelfRole } from '../classroom/roomStore';
import s from './moderation.module.css';

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

export function ParticipantsPanel({ onInvite }: { onInvite: () => void }) {
  const { actions } = useRoom();
  const list = useParticipantList();
  const room = useRoomStore((st) => st.room);
  const selfId = useRoomStore((st) => st.selfId);
  const isHost = useSelfRole() === 'host';
  const [query, setQuery] = useState('');

  const hostId = room?.hostId ?? null;
  const sorted = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR');
    const rank = (p: ParticipantState) => (p.id === hostId ? 0 : p.id === selfId ? 1 : p.handRaisedAt ? 2 : 3);
    return list
      .filter((p) => !q || p.name.toLocaleLowerCase('pt-BR').includes(q))
      .sort((a, b) => rank(a) - rank(b) || (a.handRaisedAt ?? 0) - (b.handRaisedAt ?? 0) || collator.compare(a.name, b.name));
  }, [list, query, hostId, selfId]);

  if (!room) return null;

  return (
    <div className={s.panelBody}>
      {isHost && (
        <section className={s.hostTools} aria-label="Controles da turma">
          <div className={s.hostButtons}>
            <Button variant="secondary" size="sm" icon={<MicOff size={16} />} onClick={actions.muteAll}>
              Silenciar todos
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={room.micsLocked ? <Mic size={16} /> : <Lock size={16} />}
              onClick={() => actions.setMicsLocked(!room.micsLocked)}
            >
              {room.micsLocked ? 'Liberar microfones' : 'Bloquear microfones'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={room.camerasLocked ? <Video size={16} /> : <VideoOff size={16} />}
              onClick={() => actions.setCamerasLocked(!room.camerasLocked)}
            >
              {room.camerasLocked ? 'Liberar câmeras' : 'Bloquear câmeras'}
            </Button>
            <Button variant="secondary" size="sm" icon={<UserPlus size={16} />} onClick={onInvite}>
              Convidar alunos
            </Button>
          </div>
          <Switch checked={room.boardOpenToAll} onChange={actions.setBoardOpenToAll}>
            Quadro livre para todos
          </Switch>
        </section>
      )}

      {list.length > 8 && (
        <label className={s.search}>
          <Search size={16} aria-hidden />
          <input
            type="search"
            placeholder="Buscar participante"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar participante"
          />
        </label>
      )}

      <ul className={s.list}>
        {sorted.map((p) => {
          const pIsHost = p.id === hostId;
          const drawing = canDraw(pIsHost ? 'host' : 'participant', p.boardAccess, room);
          return (
            <li key={p.id} className={cx(s.row, !p.connected && s.rowOffline)}>
              <Avatar id={p.id} name={p.name} size={34} />
              <div className={s.who}>
                <span className={s.rowName}>
                  {p.name}
                  {p.id === selfId && <span className={s.you}> (você)</span>}
                </span>
                <span className={s.rowMeta}>
                  {pIsHost ? (
                    <span className={s.hostTag}>
                      <Crown size={12} aria-hidden /> Anfitrião
                    </span>
                  ) : !p.connected ? (
                    'reconectando…'
                  ) : p.handRaisedAt ? (
                    <span className={s.handTag}>
                      <Hand size={12} aria-hidden /> mão levantada
                    </span>
                  ) : drawing ? (
                    'pode desenhar'
                  ) : (
                    'participante'
                  )}
                </span>
              </div>

              <div className={s.status} aria-hidden={isHost && !pIsHost}>
                {p.micBlocked ? <Lock size={16} className={s.warn} /> : p.mic ? <Mic size={16} /> : <MicOff size={16} className={s.off} />}
                {p.videoBlocked ? <Lock size={16} className={s.warn} /> : p.cam ? <Video size={16} /> : <VideoOff size={16} className={s.off} />}
                {drawing && <PenLine size={16} className={s.accent} />}
              </div>

              {isHost && !pIsHost && (
                <div className={s.actions}>
                  <button
                    className={cx(s.iconBtn, p.micBlocked && s.iconBtnOn)}
                    onClick={() => actions.setMicBlocked(p.id, !p.micBlocked)}
                    title={p.micBlocked ? 'Liberar microfone' : 'Bloquear microfone'}
                    aria-label={`${p.micBlocked ? 'Liberar' : 'Bloquear'} microfone de ${p.name}`}
                    aria-pressed={p.micBlocked}
                  >
                    {p.micBlocked ? <Lock size={16} /> : <MicOff size={16} />}
                  </button>
                  <button
                    className={cx(s.iconBtn, p.videoBlocked && s.iconBtnOn)}
                    onClick={() => actions.setVideoBlocked(p.id, !p.videoBlocked)}
                    title={p.videoBlocked ? 'Liberar câmera' : 'Bloquear câmera'}
                    aria-label={`${p.videoBlocked ? 'Liberar' : 'Bloquear'} câmera de ${p.name}`}
                    aria-pressed={p.videoBlocked}
                  >
                    {p.videoBlocked ? <Lock size={16} /> : <VideoOff size={16} />}
                  </button>
                  <button
                    className={cx(s.iconBtn, drawing && s.iconBtnOn)}
                    onClick={() => actions.setBoardAccess(p.id, drawing ? 'revoked' : 'granted')}
                    title={drawing ? 'Revogar quadro' : 'Liberar quadro'}
                    aria-label={`${drawing ? 'Revogar' : 'Liberar'} quadro para ${p.name}`}
                    aria-pressed={drawing}
                  >
                    {drawing ? <PenLine size={16} /> : <PenOff size={16} />}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
