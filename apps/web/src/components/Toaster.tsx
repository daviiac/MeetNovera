import { create } from 'zustand';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { NoticeTone } from '@novera/shared';
import { cx } from '../lib/cx';
import s from './ui.module.css';

interface Toast {
  id: number;
  tone: NoticeTone;
  message: string;
}

interface ToastStore {
  toasts: Toast[];
  push: (tone: NoticeTone, message: string) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useToasts = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (tone, message) => {
    const id = ++seq;
    // Evita repetir o mesmo aviso empilhado e limita a 3 visíveis.
    const rest = get().toasts.filter((t) => t.message !== message).slice(-2);
    set({ toasts: [...rest, { id, tone, message }] });
    setTimeout(() => get().dismiss(id), tone === 'danger' ? 6500 : 4500);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = (tone: NoticeTone, message: string) => useToasts.getState().push(tone, message);

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: XCircle } as const;
const TONE_CLASS = { info: s.toastInfo, success: s.toastSuccess, warning: s.toastWarning, danger: s.toastDanger } as const;

export function Toaster() {
  const toasts = useToasts((st) => st.toasts);
  return (
    <div className={s.toaster} role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.tone];
        return (
          <div key={t.id} className={cx(s.toast, TONE_CLASS[t.tone])}>
            <Icon size={18} aria-hidden />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
