import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Megaphone } from 'lucide-react';
import { eventPhase, feedImageSrc, formatCountdown, type NoveraFeedItem } from '@novera/shared';
import { cx } from '../../lib/cx';
import { SERVER_ORIGIN } from '../../lib/server-url';
import { dateParts, formatDateTime, formatRelative } from '../../lib/format';
import { preference } from '../../lib/local-store';
import { useNow } from '../../lib/useNow';
import { useSeen } from './useNoveraFeed';
import s from './feed.module.css';

interface EventRailProps {
  side: 'left' | 'right';
  title: string;
  items: NoveraFeedItem[];
}

interface Hovered {
  item: NoveraFeedItem;
  rect: DOMRect;
}

const FLYOUT_WIDTH = 280;

/**
 * Borda lateral fina com eventos (57 px, com as artes) ou comunicados (44 px)
 * Novera. Usa a sobra horizontal do palco 16:9 em telas largas; recolhe para
 * um filete de 8 px.
 */
export function EventRail({ side, title, items }: EventRailProps) {
  const prefKey = `rail.${side}`;
  const [collapsed, setCollapsed] = useState<boolean>(() => preference.get(prefKey, window.innerWidth < 720));
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const { isSeen, markSeen } = useSeen();
  const Icon = side === 'left' ? CalendarDays : Megaphone;

  const toggle = (next: boolean) => {
    setCollapsed(next);
    setHovered(null);
    preference.set(prefKey, next);
  };

  const show = (item: NoveraFeedItem, el: HTMLElement) => {
    setHovered({ item, rect: el.getBoundingClientRect() });
    markSeen(item.id);
  };

  if (collapsed) {
    return (
      <aside className={cx(s.rail, s.collapsed, s[side])} aria-label={title}>
        <button className={s.reopen} onClick={() => toggle(false)} aria-label={`Mostrar ${title.toLowerCase()}`} title={`Mostrar ${title.toLowerCase()}`}>
          {side === 'left' ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </aside>
    );
  }

  return (
    <aside className={cx(s.rail, s[side])} aria-label={title}>
      <div className={s.railHead} title={title}>
        <Icon size={16} aria-hidden />
        <span className={s.railTitle}>{title}</span>
      </div>

      <ul className={s.railItems}>
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className={s.tile}
              aria-label={`${item.title}${item.startsAt ? ` — ${formatDateTime(item.startsAt)}` : ''} (abre em nova aba)`}
              onMouseEnter={(e) => show(item, e.currentTarget)}
              onFocus={(e) => show(item, e.currentTarget)}
              onMouseLeave={() => setHovered(null)}
              onBlur={() => setHovered(null)}
            >
              <RailTileContent item={item} unseen={!isSeen(item.id)} />
            </a>
          </li>
        ))}
        {items.length === 0 && <li className={s.railEmpty}>—</li>}
      </ul>

      <button className={s.collapse} onClick={() => toggle(true)} aria-label={`Recolher ${title.toLowerCase()}`} title="Recolher">
        {side === 'left' ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
      </button>

      {hovered && createPortal(<Flyout {...hovered} side={side} />, document.body)}
    </aside>
  );
}

function RailTileContent({ item, unseen }: { item: NoveraFeedItem; unseen: boolean }) {
  const now = useNow();
  if (item.image) {
    const live = item.kind === 'event' && eventPhase(item, now) === 'live';
    let date: string | null = null;
    if (item.kind === 'event' && item.startsAt) {
      const { day, month } = dateParts(item.startsAt);
      date = `${day} ${month}`;
    }
    return (
      <>
        <span className={s.tileArt}>
          <img src={feedImageSrc(item.image, SERVER_ORIGIN)} alt="" loading="lazy" draggable={false} />
          {date && <span className={s.tileDate}>{date}</span>}
        </span>
        {live ? <span className={s.liveDot} aria-hidden /> : unseen && <span className={s.newDot} aria-hidden />}
      </>
    );
  }
  if (item.kind === 'event' && item.startsAt) {
    const { day, month } = dateParts(item.startsAt);
    const live = eventPhase(item, now) === 'live';
    return (
      <>
        <span className={s.day}>{day}</span>
        <span className={s.month}>{month}</span>
        {live && <span className={s.liveDot} aria-hidden />}
      </>
    );
  }
  return (
    <>
      <Megaphone size={16} aria-hidden />
      {unseen && <span className={s.newDot} aria-hidden />}
    </>
  );
}

/** Cartão de detalhes (em portal, por cima do palco, sem empurrar o layout). */
function Flyout({ item, rect, side }: Hovered & { side: 'left' | 'right' }) {
  const now = useNow();
  const top = Math.min(Math.max(8, rect.top - 8), window.innerHeight - (item.image ? 380 : 200));
  const left = side === 'left' ? rect.right + 10 : rect.left - 10 - FLYOUT_WIDTH;
  const phase = eventPhase(item, now);

  return (
    <div className={cx('theme-dark', s.flyout)} style={{ top, left, width: FLYOUT_WIDTH }} role="tooltip">
      {item.image && <img className={s.flyoutImage} src={feedImageSrc(item.image, SERVER_ORIGIN)} alt="" />}
      <span className={cx('label-wide', s.flyoutKind)}>{item.kind === 'event' ? 'Evento Novera' : 'Comunicado'}</span>
      <strong className={s.flyoutTitle}>{item.title}</strong>
      {item.summary && <p className={s.flyoutSummary}>{item.summary}</p>}
      <div className={s.flyoutMeta}>
        {item.kind === 'event' && !item.startsAt ? null : item.kind === 'event' && item.startsAt ? (
          phase === 'live' ? (
            <span className={s.liveTag}>AO VIVO agora</span>
          ) : (
            <>
              <span>{formatDateTime(item.startsAt)}</span>
              <span className={s.countdown}>em {formatCountdown(Date.parse(item.startsAt) - now)}</span>
            </>
          )
        ) : (
          <span>{formatRelative(item.publishedAt, now)}</span>
        )}
      </div>
      <span className={s.flyoutHint}>
        Clique para acessar <ExternalLink size={12} aria-hidden />
      </span>
    </div>
  );
}
