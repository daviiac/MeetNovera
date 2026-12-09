import { useEffect } from 'react';
import { X } from 'lucide-react';
import { MAX_STUDENTS } from '@novera/shared';
import { InviteActions } from '../../components/InviteActions';
import { useRoomStore } from './roomStore';
import s from './classroom.module.css';

/**
 * Cartão de convite do anfitrião. Abre sozinho quando ele entra numa sala vazia
 * ("Sua sala está pronta") e, depois, pelo botão "Convidar" do dock.
 */
export function InviteCard({ ready, onClose }: { ready: boolean; onClose: () => void }) {
  const room = useRoomStore((st) => st.room);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!room) return null;

  return (
    <section className={s.inviteCard} role="dialog" aria-labelledby="invite-title">
      <div className={s.inviteHead}>
        <h2 id="invite-title" className={s.inviteTitle}>
          {ready ? 'Sua sala está pronta' : 'Convidar alunos'}
        </h2>
        <button className={s.panelClose} onClick={onClose} aria-label="Fechar convite">
          <X size={18} aria-hidden />
        </button>
      </div>
      <p className={s.inviteText}>
        Envie este link para os alunos. Eles escolhem o nome, ajustam microfone e câmera e entram na aula.
      </p>
      <InviteActions code={room.code} title={room.title} scheduledFor={room.scheduledFor} autoFocus />
      <p className={s.inviteNote}>
        Quem tiver o link pode entrar, até {MAX_STUDENTS} alunos. Código da sala: <strong>{room.code}</strong>
      </p>
    </section>
  );
}
