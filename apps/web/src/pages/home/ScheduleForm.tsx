import { useState, type FormEvent } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Button } from '../../components/Button';
import { toast } from '../../components/Toaster';
import { api } from '../../lib/api';
import { hostKeys, type ScheduledRoom } from '../../lib/local-store';
import s from './home.module.css';

const DURATIONS = [30, 45, 60, 90, 120, 180];
const pad = (n: number) => String(n).padStart(2, '0');

/** Próxima hora cheia, no fuso local. */
function defaults() {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setMinutes(0, 0, 0);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:00`,
  };
}

interface ScheduleFormProps {
  onScheduled: (room: ScheduledRoom) => void;
  onCancel: () => void;
}

export function ScheduleForm({ onScheduled, onCancel }: ScheduleFormProps) {
  const initial = defaults();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [duration, setDuration] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const startsAt = new Date(`${date}T${time}`);
    if (Number.isNaN(startsAt.getTime())) return setError('Informe data e horário válidos.');
    if (startsAt.getTime() < Date.now() - 60_000) return setError('Escolha um horário no futuro.');

    setSaving(true);
    try {
      const room = await api.createRoom({
        title: title.trim() || undefined,
        scheduledFor: startsAt.toISOString(),
        durationMin: duration,
        timezone,
      });
      hostKeys.set(room.code, room.hostKey);
      onScheduled({ code: room.code, title: room.title, startsAt: room.scheduledFor!, durationMin: duration });
    } catch (err) {
      toast('danger', err instanceof Error ? err.message : 'Não foi possível agendar.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <h2 className={s.cardTitle}>Agendar aula</h2>

      <label className={s.field}>
        <span>Título da aula</span>
        <input value={title} maxLength={80} placeholder="Ex.: Revisão de Química" onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>

      <div className={s.fieldRow}>
        <label className={s.field}>
          <span>Data</span>
          <input type="date" value={date} required onChange={(e) => (setDate(e.target.value), setError(null))} />
        </label>
        <label className={s.field}>
          <span>Horário</span>
          <input type="time" value={time} required onChange={(e) => (setTime(e.target.value), setError(null))} />
        </label>
      </div>

      <label className={s.field}>
        <span>Duração</span>
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          {DURATIONS.map((d) => (
            <option key={d} value={d}>
              {d < 60 ? `${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60} min` : ''}`}
            </option>
          ))}
        </select>
      </label>

      <p className={s.hint}>Fuso horário: {timezone}</p>
      {error && (
        <p className={s.codeError} role="alert">
          {error}
        </p>
      )}

      <div className={s.cardActions}>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" icon={<CalendarCheck size={18} />} disabled={saving}>
          {saving ? 'Agendando…' : 'Confirmar agendamento'}
        </Button>
      </div>
    </form>
  );
}
