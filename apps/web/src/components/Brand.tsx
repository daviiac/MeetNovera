import { initials } from '../lib/format';
import s from './ui.module.css';

interface LogoProps {
  variant?: 'full' | 'emblem';
  /** `color` para fundos claros; `light` para fundos escuros. */
  tone?: 'color' | 'light';
  height: number;
  className?: string;
}

const SOURCES = {
  full: { color: '/brand/novera-logo.png', light: '/brand/novera-logo-light.png', ratio: 1203 / 355 },
  emblem: { color: '/brand/novera-emblem.png', light: '/brand/novera-emblem-light.png', ratio: 1 },
} as const;

export function Logo({ variant = 'full', tone = 'color', height, className }: LogoProps) {
  const src = SOURCES[variant];
  return (
    <img
      src={src[tone]}
      height={height}
      width={Math.round(height * src.ratio)}
      alt="Novera Academy"
      className={className}
      draggable={false}
    />
  );
}

/** Cores de avatar derivadas da paleta (determinísticas por id). */
const AVATAR_BACKGROUNDS = [
  'linear-gradient(135deg, #5728a5, #7244d1)',
  'linear-gradient(135deg, #471c8a, #8f6be0)',
  'linear-gradient(135deg, #a23fbf, #c46bdc)',
  'linear-gradient(135deg, #2a1150, #5728a5)',
  'linear-gradient(135deg, #7244d1, #b49cee)',
  'linear-gradient(135deg, #6d2f8e, #a23fbf)',
];

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Avatar({ id, name, size }: { id: string; name: string; size: number }) {
  return (
    <span
      className={s.avatar}
      style={{ width: size, height: size, fontSize: size * 0.38, background: AVATAR_BACKGROUNDS[hash(id) % AVATAR_BACKGROUNDS.length] }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
