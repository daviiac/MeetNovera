import { useEffect, useRef, useState } from 'react';
import { ChevronUp, ExternalLink, Sparkles } from 'lucide-react';
import { eventPhase, formatCountdown, type NoveraFeedItem } from '@novera/shared';
import { cx } from '../../lib/cx';
import { formatDateTime, formatRelative } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { useSeen } from './useNoveraFeed';
import s from './feed.module.css';

function Countdown({ item, now }: { item: NoveraFeedItem; now: number }) {
  if (!item.startsAt) return null;
  return eventPhase(item, now) === 'live' ? (
    <span className={s.liveTag}>AO VIVO</span>
  ) : (
    <span className={s.countdown}>{formatCountdown(Date.parse(item.startsAt) - now)}</span>
  );
}

/**
 * Aba "Novidades & próximos eventos", fixa no canto inferior esquerdo e sempre
 * visível, com contagem regressiva ao vivo para o próximo evento.
 */
export function CornerTab({ events, news }: { events: NoveraFeedItem[]; news: NoveraFeedItem[] }) {
  const now = useNow();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { isSeen, markSeen } = useSeen();

  const upcoming = events.filter((e) => eventPhase(e, now) !== 'ended');
  // Contagem regressiva só para eventos com data; os sem data aparecem só na lista.
  const next = upcoming.find((e) => e.startsAt);
  const unseenNews = news.filter((n) => !isSeen(n.id)).length;

  useEffect(() => {
    if (!open) return;
    markSeen(news.map((n) => n.id));
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, news, markSeen]);

  return (
    <div className={s.corner} ref={wrapRef}>
      <button
        className={cx(s.cornerTab, open && s.cornerOpen)}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="novera-news"
      >
        <Sparkles size={18} className={s.cornerIcon} aria-hidden />
        <span className={s.cornerText}>
          <span className={cx('label-wide', s.cornerLabel)}>{!next ? 'Novidades Novera' : eventPhase(next, now) === 'live' ? 'Acontecendo agora' : 'Próximo evento'}</span>
          <span className={s.cornerTitle}>{next ? next.title : `${news.length} novidades`}</span>
        </span>
        {next && <Countdown item={next} now={now} />}
        {unseenNews > 0 && <span className={s.cornerDot} aria-label={`${unseenNews} novidades não vistas`} />}
        <ChevronUp size={16} className={s.chevron} aria-hidden />
      </button>

      {open && (
        <div id="novera-news" className={s.popover} role="dialog" aria-label="Novidades e próximos eventos">
          <section>
            <h3 className={cx('label-wide', s.popTitle)}>Próximos eventos</h3>
            {upcoming.length === 0 && <p className={s.popEmpty}>Nenhum evento agendado.</p>}
            <ul className={s.popList}>
              {upcoming.map((e) => (
                <li key={e.id}>
                  <a href={e.url} target="_blank" rel="noopener noreferrer" className={s.popItem}>
                    <span className={s.popItemMain}>
                      <strong>{e.title}</strong>
                      {(e.startsAt || e.summary) && (
                        <span className={s.popMeta}>{e.startsAt ? formatDateTime(e.startsAt) : e.summary}</span>
                      )}
                    </span>
                    <Countdown item={e} now={now} />
                    <ExternalLink size={14} className={s.popExt} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className={cx('label-wide', s.popTitle)}>Novidades</h3>
            {news.length === 0 && <p className={s.popEmpty}>Sem novidades no momento.</p>}
            <ul className={s.popList}>
              {news.map((n) => (
                <li key={n.id}>
                  <a href={n.url} target="_blank" rel="noopener noreferrer" className={s.popItem}>
                    <span className={s.popItemMain}>
                      <strong>{n.title}</strong>
                      {n.summary && <span className={s.popMeta}>{n.summary}</span>}
                    </span>
                    <span className={s.popMeta}>{formatRelative(n.publishedAt, now)}</span>
                    <ExternalLink size={14} className={s.popExt} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
