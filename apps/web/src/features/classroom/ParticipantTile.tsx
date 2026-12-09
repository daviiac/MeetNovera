import { memo } from 'react';
import { Crown, Hand, Lock, MicOff, WifiOff } from 'lucide-react';
import type { ParticipantState } from '@novera/shared';
import { Avatar } from '../../components/Brand';
import { cx } from '../../lib/cx';
import { ordinal } from '../../lib/format';
import { VideoView } from '../media/MediaViews';
import type { VideoViewState } from '../media/useClassroomMedia';
import s from './stage.module.css';

export interface TileModel {
  participant: ParticipantState;
  isHost: boolean;
  isSelf: boolean;
  video: MediaStreamTrack | null;
  /** Vídeo recebido: avisa o servidor se está na tela e o tamanho (ausente no próprio vídeo). */
  onVideoView?: (view: VideoViewState) => void;
  speaking: boolean;
  /** Posição na fila (só exibida ao anfitrião). */
  handPosition: number | null;
}

export const ParticipantTile = memo(function ParticipantTile({ tile, compact }: { tile: TileModel; compact?: boolean }) {
  const { participant: p, isHost, isSelf, video, onVideoView, speaking, handPosition } = tile;
  const showVideo = !!video && p.cam && !p.videoBlocked;

  return (
    <figure
      className={cx(s.tile, speaking && s.speaking, !p.connected && s.offline, compact && s.compact)}
      aria-label={`${p.name}${isSelf ? ' (você)' : ''}${isHost ? ', anfitrião' : ''}`}
    >
      {showVideo ? (
        <VideoView track={video} mirror={isSelf} className={s.video} onView={onVideoView} />
      ) : (
        <div className={s.avatarWrap}>
          <Avatar id={p.id} name={p.name} size={compact ? 44 : 72} />
        </div>
      )}

      <div className={s.badges}>
        {isHost && (
          <span className={cx(s.badge, s.badgeHost)} title="Anfitrião">
            <Crown size={13} aria-hidden />
            {!compact && 'Anfitrião'}
          </span>
        )}
        {p.videoBlocked && (
          <span className={cx(s.badge, s.badgeMuted)} title="Câmera bloqueada pelo anfitrião">
            <Lock size={13} aria-hidden />
          </span>
        )}
      </div>

      {p.handRaisedAt !== null && (
        <span className={s.hand} title="Mão levantada">
          <Hand size={15} aria-hidden />
          {handPosition !== null && ordinal(handPosition)}
        </span>
      )}

      <figcaption className={s.nameplate}>
        {p.micBlocked ? (
          <Lock size={14} className={s.micOff} aria-label="microfone bloqueado pelo anfitrião" />
        ) : (
          !p.mic && <MicOff size={14} className={s.micOff} aria-label="microfone desligado" />
        )}
        <span className={s.name}>
          {p.name}
          {isSelf && ' (você)'}
        </span>
      </figcaption>

      {!p.connected && (
        <div className={s.reconnecting}>
          <WifiOff size={16} aria-hidden /> reconectando…
        </div>
      )}
    </figure>
  );
});
