import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../lib/cx';
import s from './ui.module.css';

interface ButtonStyle {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  block?: boolean;
}

interface ButtonProps extends ButtonStyle, ButtonHTMLAttributes<HTMLButtonElement> {}

/** Link com a aparência de botão (ex.: abrir o WhatsApp ou o e-mail). */
export function LinkButton({ variant = 'primary', size = 'md', icon, block, className, children, ...rest }: ButtonStyle & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={cx(s.btn, s[variant], size !== 'md' && s[size], block && s.block, className)} {...rest}>
      {icon}
      {children}
    </a>
  );
}

export function Button({ variant = 'primary', size = 'md', icon, block, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(s.btn, s[variant], size !== 'md' && s[size], block && s.block, className)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
