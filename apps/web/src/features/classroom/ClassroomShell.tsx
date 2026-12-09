import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import type { JoinRoomResponse } from '@novera/shared';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { toast } from '../../components/Toaster';
import { RemoteAudio } from '../media/MediaViews';
import { useClassroomMedia } from '../media/useClassroomMedia';
import { EventRail } from '../novera-feed/EventRail';
import { useNoveraFeed } from '../novera-feed/useNoveraFeed';
import { ControlDock, type PanelId } from './ControlDock';
import { InviteCard } from './InviteCard';
import { useRoom } from './RoomConnection';
import { useParticipantList, useRoomStore, useSelf, useSelfRole } from './roomStore';
import { SidePanel } from './SidePanel';
import { Stage } from './Stage';
import s from './classroom.module.css';

export interface MediaPrefs {
  mic: boolean;
  cam: boolean;
  noiseSuppression: boolean;
}

/**
 * Layout da sala:
 *   [borda Eventos] [palco] [painel opcional] [borda Comunicados]
 *   [dock: aba Novidades | mic, câmera, mão/quadro | sala, pessoas, mãos, sair]
 */
export function ClassroomShell({ join, prefs, onLeave }: { join: JoinRoomResponse; prefs: MediaPrefs; onLeave: () => void }) {
  const media = useClassroomMedia({
    media: join.media,
    initialMic: prefs.mic,
    initialCam: prefs.cam,
    noiseSuppression: prefs.noiseSuppression,
  });
  const { socket, actions } = useRoom();
  const status = useRoomStore((st) => st.status);
  const self = useSelf();
  const role = useSelfRole();
  const others = useParticipantList().filter((p) => p.connected && p.id !== self?.id).length;
  const feed = useNoveraFeed();
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  /** Convite aberto: 'ready' quando abriu sozinho na sala vazia, 'manual' pelo botão. */
  const [invite, setInvite] = useState<'ready' | 'manual' | null>(null);
  const autoInvited = useRef(false);

  const { micOn, camOn, setMic, setCam, error } = media;

  // Informa o estado de mic/câmera (inclusive após reconectar).
  useEffect(() => {
    if (status === 'live') actions.reportMedia(micOn, camOn);
  }, [micOn, camOn, status, actions]);

  // Moderação recebida: silenciar e câmera bloqueada.
  useEffect(() => {
    const onForceMute = ({ by }: { by: string }) => {
      void setMic(false);
      toast('warning', `${by} silenciou seu microfone.`);
    };
    socket.on('mod:force-mute', onForceMute);
    return () => {
      socket.off('mod:force-mute', onForceMute);
    };
  }, [socket, setMic]);

  useEffect(() => {
    if (self?.videoBlocked && camOn) void setCam(false);
  }, [self?.videoBlocked, camOn, setCam]);

  useEffect(() => {
    if (self?.micBlocked && micOn) void setMic(false);
  }, [self?.micBlocked, micOn, setMic]);

  useEffect(() => {
    if (error) toast('danger', error);
  }, [error]);

  useEffect(() => {
    if (!join.media) toast('info', 'Modo prévia: voz e vídeo estão desligados neste servidor. Quadro, mãos e moderação funcionam normalmente.');
  }, [join.media]);

  // Anfitrião numa sala vazia: mostra o link para convidar a turma (uma vez por entrada).
  useEffect(() => {
    if (autoInvited.current || status !== 'live' || role !== 'host') return;
    autoInvited.current = true;
    if (others === 0) setInvite('ready');
  }, [status, role, others]);

  const closeInvite = useCallback(() => setInvite(null), []);
  const inviteFromPanel = () => {
    // No celular o painel cobre o palco: fecha para o convite aparecer.
    if (window.matchMedia('(max-width: 720px)').matches) setPanel(null);
    setInvite('manual');
  };

  const togglePanel = (p: PanelId) => setPanel((current) => (current === p ? null : p));
  const requestLeave = () => (role === 'host' && others > 0 ? setConfirmLeave(true) : onLeave());

  return (
    <div className={`theme-dark ${s.shell}`}>
      <EventRail side="left" title="Eventos" items={feed.events} />

      <main className={s.stageArea} aria-label="Palco da aula">
        {status === 'live' && <Stage media={media} />}
        {status === 'live' && invite && <InviteCard ready={invite === 'ready'} onClose={closeInvite} />}
        {status === 'connecting' && (
          <div className={s.overlay}>
            <Loader2 size={28} className={s.spin} aria-hidden />
            Conectando à sala…
          </div>
        )}
        {status === 'reconnecting' && (
          <div className={s.banner} role="status">
            <WifiOff size={16} aria-hidden /> Conexão instável, reconectando…
          </div>
        )}
      </main>

      {panel && <SidePanel panel={panel} onPanel={setPanel} onInvite={inviteFromPanel} onClose={() => setPanel(null)} />}

      <EventRail side="right" title="Comunicados" items={feed.announcements} />

      <ControlDock
        media={media}
        feed={feed}
        panel={panel}
        onPanel={togglePanel}
        inviteOpen={!!invite}
        onInvite={() => setInvite((current) => (current ? null : 'manual'))}
        onLeave={requestLeave}
      />
      <RemoteAudio remote={media.remote} />

      <ConfirmDialog
        open={confirmLeave}
        title="Sair da aula?"
        confirmLabel="Sair mesmo assim"
        tone="danger"
        onConfirm={() => {
          setConfirmLeave(false);
          onLeave();
        }}
        onCancel={() => setConfirmLeave(false)}
      >
        Você é o anfitrião: se sair, a turma fica sem moderação até você voltar. Para voltar com os controles, entre pelo mesmo
        link neste navegador.
      </ConfirmDialog>
    </div>
  );
}
