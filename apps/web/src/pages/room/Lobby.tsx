import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Crown, Loader2, LogIn, Mic, MicOff, Users, Video, VideoOff } from 'lucide-react';
import { formatCountdown, type JoinRoomResponse, type RoomInfoResponse } from '@novera/shared';
import { Avatar, Logo } from '../../components/Brand';
import { Button } from '../../components/Button';
import { Switch } from '../../components/Switch';
import type { MediaPrefs } from '../../features/classroom/ClassroomShell';
import { ApiRequestError, ServerOfflineError, api } from '../../lib/api';
import { cx } from '../../lib/cx';
import { formatDateTime } from '../../lib/format';
import { displayName, getClientId, hostKeys, preference } from '../../lib/local-store';
import { useNow } from '../../lib/useNow';
import { LeftScreen } from './LeftScreen';
import s from './room.module.css';

type RoomLoad = { state: 'loading' } | { state: 'ready'; room: RoomInfoResponse } | { state: 'error'; notFound: boolean; message: string };

const NAME_MAX = 40;

/** Pré-visualização local de câmera/microfone antes de entrar. */
function useDevicePreview(cam: boolean, mic: boolean, noiseSuppression: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<{ device: 'cam' | 'mic'; message: string } | null>(null);

  useEffect(() => {
    if (!cam && !mic) {
      setStream(null);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError({ device: cam ? 'cam' : 'mic', message: 'Câmera e microfone exigem conexão segura (HTTPS).' });
      return;
    }
    let cancelled = false;
    let acquired: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({
        video: cam ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
        audio: mic ? { noiseSuppression, echoCancellation: true, autoGainControl: true } : false,
      })
      .then((media) => {
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        acquired = media;
        setError(null);
        setStream(media);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : '';
        const message =
          name === 'NotAllowedError'
            ? 'Permissão negada. Libere o acesso nas configurações do navegador.'
            : name === 'NotFoundError'
              ? 'Nenhum dispositivo encontrado.'
              : name === 'NotReadableError'
                ? 'O dispositivo está em uso por outro aplicativo.'
                : 'Não foi possível acessar o dispositivo.';
        setError({ device: cam ? 'cam' : 'mic', message });
        setStream(null);
      });
    return () => {
      cancelled = true;
      acquired?.getTracks().forEach((t) => t.stop());
    };
  }, [cam, mic, noiseSuppression]);

  return { stream, error };
}

interface LobbyProps {
  code: string;
  onJoined: (join: JoinRoomResponse, prefs: MediaPrefs) => void;
}

export function Lobby({ code, onJoined }: LobbyProps) {
  const [load, setLoad] = useState<RoomLoad>({ state: 'loading' });
  const [name, setName] = useState(() => displayName.get());
  const [mic, setMic] = useState(false);
  const [cam, setCam] = useState(false);
  const [noiseSuppression, setNoiseSuppression] = useState(() => preference.get('noiseSuppression', true));
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const now = useNow();
  const isHost = !!hostKeys.get(code);

  const preview = useDevicePreview(cam, mic, noiseSuppression);

  useEffect(() => {
    let active = true;
    api
      .getRoom(code)
      .then((room) => active && setLoad({ state: 'ready', room }))
      .catch((err: unknown) => {
        if (!active) return;
        const notFound = err instanceof ApiRequestError && err.status === 404;
        setLoad({ state: 'error', notFound, message: err instanceof Error ? err.message : 'Erro ao carregar a sala.' });
      });
    return () => {
      active = false;
    };
  }, [code]);

  // Falha de permissão desliga o dispositivo correspondente.
  useEffect(() => {
    if (preview.error?.device === 'cam') setCam(false);
    if (preview.error?.device === 'mic') setMic(false);
  }, [preview.error]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.srcObject = cam ? preview.stream : null;
  }, [preview.stream, cam]);

  if (load.state === 'error' && load.notFound) {
    return <LeftScreen title="Sala não encontrada" reason={`Não existe sala com o código ${code}. Confira o link com quem convidou você.`} />;
  }

  async function join(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setJoinError('Informe como você quer aparecer na aula.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    displayName.set(trimmed);
    preference.set('noiseSuppression', noiseSuppression);
    try {
      const result = await api.joinRoom(code, { name: trimmed, clientId: getClientId(), hostKey: hostKeys.get(code) });
      // A aula abre seus próprios dispositivos; libera os da pré-visualização antes.
      preview.stream?.getTracks().forEach((t) => t.stop());
      onJoined(result, { mic, cam, noiseSuppression });
    } catch (err) {
      setJoinError(
        err instanceof ServerOfflineError && err.reason === 'fora-do-ar'
          ? 'A sala está criada, mas a aula ao vivo ainda não pode começar: o servidor das aulas não está no ar.'
          : err instanceof Error
            ? err.message
            : 'Não foi possível entrar na sala.',
      );
      setJoining(false);
    }
  }

  const room = load.state === 'ready' ? load.room : null;
  const startsIn = room?.scheduledFor ? Date.parse(room.scheduledFor) - now : 0;
  const full = !!room && room.participantCount >= room.capacity;
  const showVideo = cam && !!preview.stream;

  return (
    <div className={`theme-dark ${s.page}`}>
      <header className={s.header}>
        <Link to="/" aria-label="Ir para o início">
          <Logo tone="light" height={36} />
        </Link>
      </header>

      <main className={s.lobby}>
        <section className={s.previewCol} aria-label="Pré-visualização">
          <div className={s.preview}>
            <video ref={videoRef} className={cx(s.previewVideo, !showVideo && s.hidden)} autoPlay playsInline muted />
            {!showVideo && (
              <div className={s.previewEmpty}>
                <Avatar id={name || 'anon'} name={name || '?'} size={88} />
                <span>{cam ? 'Abrindo a câmera…' : 'Câmera desligada'}</span>
              </div>
            )}
            <div className={s.previewControls}>
              <button
                type="button"
                className={cx(s.deviceBtn, !mic && s.deviceOff)}
                onClick={() => setMic((v) => !v)}
                aria-pressed={mic}
                aria-label={mic ? 'Desligar microfone' : 'Ligar microfone'}
                title={mic ? 'Desligar microfone' : 'Ligar microfone'}
              >
                {mic ? <Mic size={20} /> : <MicOff size={20} />}
              </button>
              <button
                type="button"
                className={cx(s.deviceBtn, !cam && s.deviceOff)}
                onClick={() => setCam((v) => !v)}
                aria-pressed={cam}
                aria-label={cam ? 'Desligar câmera' : 'Ligar câmera'}
                title={cam ? 'Desligar câmera' : 'Ligar câmera'}
              >
                {cam ? <Video size={20} /> : <VideoOff size={20} />}
              </button>
            </div>
          </div>
          {preview.error && (
            <p className={s.deviceError} role="alert">
              {preview.error.device === 'cam' ? 'Câmera: ' : 'Microfone: '}
              {preview.error.message}
            </p>
          )}
          <div className={s.previewOptions}>
            <Switch checked={noiseSuppression} onChange={setNoiseSuppression}>
              Redução de ruído
            </Switch>
            <span className={s.hint}>Você entra com microfone e câmera como estiverem aqui.</span>
          </div>
        </section>

        <section className={s.joinCol}>
          {load.state === 'loading' && (
            <div className={s.loading}>
              <Loader2 size={22} className={s.spin} aria-hidden /> Carregando a sala…
            </div>
          )}

          {load.state === 'error' && <p className={s.joinError}>{load.message}</p>}

          {room && (
            <>
              <p className={`label-wide ${s.kicker}`}>Sala {room.code}</p>
              <h1 className={s.roomTitle}>{room.title}</h1>

              <ul className={s.facts}>
                {room.scheduledFor && (
                  <li>
                    <CalendarClock size={16} aria-hidden />
                    {formatDateTime(room.scheduledFor)}
                    {startsIn > 0 && <span className={s.countdown}>começa em {formatCountdown(startsIn)}</span>}
                  </li>
                )}
                <li>
                  <Users size={16} aria-hidden />
                  {room.participantCount === 0
                    ? 'Ninguém na sala ainda'
                    : `${room.participantCount} ${room.participantCount === 1 ? 'pessoa' : 'pessoas'} na sala`}
                  <span className={s.capacity}>· até {room.capacity - 1} alunos</span>
                </li>
                {full && <li className={s.warnFact}>A sala está no limite de participantes; a entrada depende de alguém sair.</li>}
                {isHost && (
                  <li className={s.hostFact}>
                    <Crown size={16} aria-hidden />
                    Você criou esta sala neste navegador.
                  </li>
                )}
              </ul>

              <form className={s.joinForm} onSubmit={join} noValidate>
                <label htmlFor="display-name" className={s.fieldLabel}>
                  Seu nome na aula
                </label>
                <input
                  id="display-name"
                  className={s.input}
                  value={name}
                  maxLength={NAME_MAX}
                  autoComplete="name"
                  placeholder="Como os outros vão ver você"
                  onChange={(e) => {
                    setName(e.target.value);
                    setJoinError(null);
                  }}
                  aria-invalid={!!joinError}
                  aria-describedby={joinError ? 'join-error' : undefined}
                  autoFocus={!name}
                />
                {joinError && (
                  <p id="join-error" className={s.joinError} role="alert">
                    {joinError}
                  </p>
                )}
                <Button type="submit" size="lg" block icon={joining ? <Loader2 size={20} className={s.spin} /> : <LogIn size={20} />} disabled={joining}>
                  {joining ? 'Entrando…' : 'Entrar na aula'}
                </Button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
