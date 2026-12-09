import type { ReactNode } from 'react';
import { Copy, Hand, LayoutGrid, Lock, Mic, MicOff, PhoneOff, Presentation, UserPlus, Users, Video, VideoOff, type LucideIcon } from 'lucide-react';
import { cx } from '../../lib/cx';
import { ordinal } from '../../lib/format';
import { copyRoomLink } from '../../lib/room-link';
import type { ClassroomMedia } from '../media/useClassroomMedia';
import { CornerTab } from '../novera-feed/CornerTab';
import type { NoveraFeedState } from '../novera-feed/useNoveraFeed';
import { useRoom } from './RoomConnection';
import { useHandQueue, useParticipantList, useRoomStore, useSelf, useSelfRole } from './roomStore';
import s from './classroom.module.css';

export type PanelId = 'people' | 'hands';

interface DockButtonProps {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  /** Estado "desligado" (mic/câmera): destaque de alerta. */
  off?: boolean;
  active?: boolean;
  disabled?: boolean;
  caption?: ReactNode;
  badge?: string;
  badgeTone?: 'neutral' | 'warning';
}

function DockButton({ label, icon: Icon, onClick, off, active, disabled, caption, badge, badgeTone = 'neutral' }: DockButtonProps) {
  return (
    <button
      className={cx(s.dockBtn, off && s.dockBtnOff, active && s.dockBtnActive, caption != null && s.dockBtnWide)}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
    >
      <Icon size={20} aria-hidden />
      {caption != null && <span className={s.dockCaption}>{caption}</span>}
      {badge && <span className={cx(s.dockBadge, badgeTone === 'warning' && s.dockBadgeWarn)}>{badge}</span>}
    </button>
  );
}

interface ControlDockProps {
  media: ClassroomMedia;
  feed: NoveraFeedState;
  panel: PanelId | null;
  onPanel: (panel: PanelId) => void;
  inviteOpen: boolean;
  onInvite: () => void;
  onLeave: () => void;
}

export function ControlDock({ media, feed, panel, onPanel, inviteOpen, onInvite, onLeave }: ControlDockProps) {
  const { actions } = useRoom();
  const room = useRoomStore((st) => st.room);
  const self = useSelf();
  const isHost = useSelfRole() === 'host';
  const queue = useHandQueue();
  const present = useParticipantList().filter((p) => p.connected).length;

  const handRaised = !!self?.handRaisedAt;
  const handPosition = handRaised ? queue.findIndex((p) => p.id === self?.id) + 1 : 0;
  const camLocked = !!self?.videoBlocked;
  const micLocked = !!self?.micBlocked;

  return (
    <footer className={s.dock}>
      <div className={s.dockLeft}>
        <CornerTab events={feed.events} news={feed.news} />
      </div>

      <div className={s.dockCenter} role="toolbar" aria-label="Controles da aula">
        <DockButton
          label={micLocked ? 'Microfone bloqueado pelo anfitrião' : media.micOn ? 'Desligar microfone' : 'Ligar microfone'}
          icon={micLocked ? Lock : media.micOn ? Mic : MicOff}
          off={!media.micOn}
          disabled={micLocked}
          onClick={() => void media.setMic(!media.micOn)}
        />
        <DockButton
          label={camLocked ? 'Câmera bloqueada pelo anfitrião' : media.camOn ? 'Desligar câmera' : 'Ligar câmera'}
          icon={camLocked ? Lock : media.camOn ? Video : VideoOff}
          off={!media.camOn}
          disabled={camLocked}
          onClick={() => void media.setCam(!media.camOn)}
        />
        {isHost && room ? (
          <DockButton
            label={room.stage === 'board' ? 'Voltar para os vídeos (para todos)' : 'Abrir o quadro (para todos)'}
            icon={room.stage === 'board' ? LayoutGrid : Presentation}
            active={room.stage === 'board'}
            caption={room.stage === 'board' ? 'Vídeos' : 'Quadro'}
            onClick={() => void actions.setStage(room.stage === 'board' ? 'videos' : 'board')}
          />
        ) : (
          <DockButton
            label={handRaised ? 'Baixar a mão' : 'Levantar a mão'}
            icon={Hand}
            active={handRaised}
            caption={handRaised ? `Na fila · ${ordinal(handPosition)}` : 'Levantar a mão'}
            onClick={() => void (handRaised ? actions.lowerHand() : actions.raiseHand())}
          />
        )}
      </div>

      <div className={s.dockRight}>
        {room && (
          <div className={s.roomInfo}>
            <span className={s.roomTitle} title={room.title}>
              {room.title}
            </span>
            <button className={s.roomCode} onClick={() => void copyRoomLink(room.code)} title="Copiar link da aula">
              {room.code}
              <Copy size={12} aria-hidden />
            </button>
          </div>
        )}
        {isHost && (
          <span className={s.dockInvite}>
            <DockButton label="Convidar alunos" icon={UserPlus} active={inviteOpen} onClick={onInvite} />
          </span>
        )}
        <DockButton label="Pessoas na sala" icon={Users} active={panel === 'people'} badge={String(present)} onClick={() => onPanel('people')} />
        {isHost && (
          <DockButton
            label="Mãos levantadas"
            icon={Hand}
            active={panel === 'hands'}
            badge={queue.length ? String(queue.length) : undefined}
            badgeTone="warning"
            onClick={() => onPanel('hands')}
          />
        )}
        <button className={s.leave} onClick={onLeave} title="Sair da aula">
          <PhoneOff size={18} aria-hidden />
          <span>Sair</span>
        </button>
      </div>
    </footer>
  );
}
