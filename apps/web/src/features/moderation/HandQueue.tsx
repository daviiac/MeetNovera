import { Hand, Megaphone, PenLine, PenOff, X } from 'lucide-react';
import { canDraw } from '@novera/shared';
import { Avatar } from '../../components/Brand';
import { Button } from '../../components/Button';
import { cx } from '../../lib/cx';
import { formatWaiting, ordinal } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { useRoom } from '../classroom/RoomConnection';
import { useHandQueue, useRoomStore } from '../classroom/roomStore';
import s from './moderation.module.css';

/** Fila de pedidos de ajuda, por ordem de chegada (visível ao anfitrião). */
export function HandQueue() {
  const { actions } = useRoom();
  const queue = useHandQueue();
  const room = useRoomStore((st) => st.room);
  const now = useNow();

  if (!room) return null;

  if (queue.length === 0) {
    return (
      <div className={s.empty}>
        <Hand size={28} aria-hidden />
        <p>Nenhuma mão levantada.</p>
        <p className={s.emptyHint}>Quando alguém pedir ajuda, aparece aqui por ordem de chegada.</p>
      </div>
    );
  }

  return (
    <div className={s.panelBody}>
      <div className={s.queueHeader}>
        <span>
          {queue.length} {queue.length === 1 ? 'pedido' : 'pedidos'} na fila
        </span>
        <Button variant="ghost" size="sm" onClick={actions.lowerAllHands}>
          Baixar todas
        </Button>
      </div>
      <ol className={s.list}>
        {queue.map((p, i) => {
          const drawing = canDraw('participant', p.boardAccess, room);
          return (
            <li key={p.id} className={cx(s.row, s.queueRow, i === 0 && s.first)}>
              <span className={s.position} aria-label={`${ordinal(i + 1)} da fila`}>
                {i + 1}
              </span>
              <Avatar id={p.id} name={p.name} size={34} />
              <div className={s.who}>
                <span className={s.rowName}>{p.name}</span>
                <span className={s.rowMeta}>esperando há {formatWaiting(p.handRaisedAt!, now)}</span>
              </div>
              <div className={s.queueActions}>
                <Button size="sm" icon={<Megaphone size={15} />} onClick={() => actions.callHand(p.id)}>
                  Chamar
                </Button>
                <button
                  className={cx(s.iconBtn, drawing && s.iconBtnOn)}
                  onClick={() => actions.setBoardAccess(p.id, drawing ? 'revoked' : 'granted')}
                  title={drawing ? 'Revogar quadro' : 'Liberar quadro'}
                  aria-label={`${drawing ? 'Revogar' : 'Liberar'} quadro para ${p.name}`}
                  aria-pressed={drawing}
                >
                  {drawing ? <PenLine size={16} /> : <PenOff size={16} />}
                </button>
                <button className={s.iconBtn} onClick={() => actions.dismissHand(p.id)} title="Dispensar" aria-label={`Dispensar a mão de ${p.name}`}>
                  <X size={16} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
