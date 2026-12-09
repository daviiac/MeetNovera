import type { ReactNode } from 'react';
import s from './ui.module.css';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
}

export function Switch({ checked, onChange, children, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={s.switch}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className={s.switchTrack} aria-hidden />
      <span>{children}</span>
    </button>
  );
}
