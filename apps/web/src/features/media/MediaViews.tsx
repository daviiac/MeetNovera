import { useEffect, useRef } from 'react';
import type { RemoteMedia, VideoViewState } from './useClassroomMedia';

/**
 * Exibe uma trilha de vídeo. Com `onView`, informa se o vídeo está na tela (e
 * a aba visível) e a altura exibida: o servidor pausa o que ninguém está vendo
 * e manda a camada certa para o tamanho do tile.
 */
export function VideoView({
  track,
  mirror,
  className,
  onView,
}: {
  track: MediaStreamTrack;
  mirror?: boolean;
  className?: string;
  onView?: (view: VideoViewState) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [track]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !onView) return;
    let intersecting = false;
    let height = 0;
    const report = () =>
      onView({
        visible: intersecting && height > 0 && document.visibilityState === 'visible',
        height: Math.round(height * (window.devicePixelRatio || 1)),
      });
    const io = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      report();
    });
    const ro = new ResizeObserver(([entry]) => {
      height = entry.contentRect.height;
      report();
    });
    io.observe(el);
    ro.observe(el);
    document.addEventListener('visibilitychange', report);
    return () => {
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', report);
      onView({ visible: false, height: 0 });
    };
  }, [onView]);

  return (
    <video
      ref={ref}
      className={className}
      autoPlay
      playsInline
      muted
      style={mirror ? { transform: 'scaleX(-1)' } : undefined}
    />
  );
}

function AudioSink({ track }: { track: MediaStreamTrack }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [track]);
  return <audio ref={ref} autoPlay />;
}

/** Toca o áudio de todos os participantes remotos (elementos ocultos). */
export function RemoteAudio({ remote }: { remote: ReadonlyMap<string, RemoteMedia> }) {
  const sinks: JSX.Element[] = [];
  remote.forEach((media, id) => {
    if (media.audio) sinks.push(<AudioSink key={id} track={media.audio} />);
  });
  return <div hidden>{sinks}</div>;
}
