import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarClock, Copy, LogIn, Plus } from 'lucide-react';
import { normalizeRoomCode } from '@novera/shared';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Brand';
import { InviteActions } from '../../components/InviteActions';
import { toast } from '../../components/Toaster';
import { api } from '../../lib/api';
import { formatDateTime, formatRelative } from '../../lib/format';
import { hostKeys, scheduledRooms, type ScheduledRoom } from '../../lib/local-store';
import { copyRoomLink } from '../../lib/room-link';
import { ScheduleForm } from './ScheduleForm';
import s from './home.module.css';

export function HomePage() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [justScheduled, setJustScheduled] = useState<ScheduledRoom | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return scheduledRooms
      .list()
      .filter((r) => Date.parse(r.startsAt) + r.durationMin * 60_000 > now)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  }, [version]); // `version` muda quando um novo agendamento é salvo

  async function createNow() {
    setCreating(true);
    try {
      const room = await api.createRoom({});
      hostKeys.set(room.code, room.hostKey);
      navigate(`/sala/${room.code}`);
    } catch (err) {
      toast('danger', err instanceof Error ? err.message : 'Não foi possível criar a sala.');
      setCreating(false);
    }
  }

  function joinByCode(e: FormEvent) {
    e.preventDefault();
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      setCodeError('Código inválido. Use o formato XXXX-XXXX.');
      return;
    }
    navigate(`/sala/${normalized}`);
  }

  return (
    <div className={`theme-light ${s.page}`}>
      <header className={s.header}>
        <Logo height={44} />
        <span className={`label-wide ${s.tagline}`}>Aulas ao vivo</span>
      </header>

      <main className={s.main}>
        <section className={s.hero}>
          <p className={`label-wide ${s.kicker}`}>Sala de aula Novera</p>
          <h1 className={s.title}>Sua aula começa em um clique.</h1>
          <svg className={s.swoosh} viewBox="0 0 520 70" aria-hidden>
            <defs>
              <linearGradient id="nv-swoosh" x1="0" x2="1">
                <stop offset="0" stopColor="#5728a5" />
                <stop offset="0.55" stopColor="#7244d1" />
                <stop offset="1" stopColor="#b49cee" />
              </linearGradient>
            </defs>
            <path d="M0 50 C150 70 350 66 520 6 C372 56 168 64 0 50 Z" fill="url(#nv-swoosh)" />
          </svg>
          <p className={s.lead}>
            Quadro interativo em tempo real, fila de mãos levantadas e moderação completa para turmas de até 50 alunos.
          </p>

          <div className={s.actions}>
            <Button size="lg" icon={<Plus size={20} />} onClick={createNow} disabled={creating}>
              {creating ? 'Criando sala…' : 'Criar sala'}
            </Button>
            <Button
              size="lg"
              variant="secondary"
              icon={<CalendarClock size={20} />}
              onClick={() => {
                setScheduling(true);
                setJustScheduled(null);
              }}
              aria-expanded={scheduling}
            >
              Agendar aula
            </Button>
          </div>

          <form className={s.codeForm} onSubmit={joinByCode} noValidate>
            <label htmlFor="room-code" className={s.codeLabel}>
              Tem um código?
            </label>
            <div className={s.codeRow}>
              <input
                id="room-code"
                className={s.codeInput}
                placeholder="XXXX-XXXX"
                value={code}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!!codeError}
                aria-describedby={codeError ? 'room-code-error' : undefined}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeError(null);
                }}
              />
              <Button type="submit" variant="ghost" icon={<LogIn size={18} />} disabled={!code.trim()}>
                Entrar
              </Button>
            </div>
            {codeError && (
              <p id="room-code-error" className={s.codeError}>
                {codeError}
              </p>
            )}
          </form>
        </section>

        <aside className={s.side}>
          {scheduling && (
            <div className={s.card}>
              <ScheduleForm
                onCancel={() => setScheduling(false)}
                onScheduled={(room) => {
                  scheduledRooms.add(room);
                  setJustScheduled(room);
                  setScheduling(false);
                  setVersion((v) => v + 1);
                }}
              />
            </div>
          )}

          {justScheduled && (
            <div className={`${s.card} ${s.success}`} role="status">
              <p className={`label-wide ${s.successKicker}`}>Aula agendada</p>
              <h2 className={s.cardTitle}>{justScheduled.title}</h2>
              <p className={s.muted}>{formatDateTime(justScheduled.startsAt)}</p>
              <p className={s.inviteHint}>Envie o link para os alunos. Eles entram por ele no horário da aula.</p>
              <InviteActions code={justScheduled.code} title={justScheduled.title} scheduledFor={justScheduled.startsAt} />
              <div className={s.cardActions}>
                <Button variant="ghost" size="sm" icon={<ArrowRight size={16} />} onClick={() => navigate(`/sala/${justScheduled.code}`)}>
                  Entrar agora
                </Button>
              </div>
            </div>
          )}

          <div className={s.card}>
            <h2 className={s.cardTitle}>Aulas agendadas</h2>
            {upcoming.length === 0 ? (
              <p className={s.muted}>Nenhuma aula agendada neste navegador. Use “Agendar aula” para marcar data e horário.</p>
            ) : (
              <ul className={s.list}>
                {upcoming.map((room) => (
                  <li key={room.code} className={s.listItem}>
                    <div className={s.listText}>
                      <strong>{room.title}</strong>
                      <span className={s.muted}>
                        {formatDateTime(room.startsAt)} · {formatRelative(room.startsAt)}
                      </span>
                    </div>
                    <div className={s.listActions}>
                      <Button variant="ghost" size="sm" aria-label={`Copiar link de ${room.title}`} onClick={() => copyRoomLink(room.code)}>
                        <Copy size={16} />
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => navigate(`/sala/${room.code}`)}>
                        Abrir
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
