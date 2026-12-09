import { toast } from '../components/Toaster';
import { formatDateTime } from './format';

export const roomLink = (code: string) => `${window.location.origin}/sala/${code}`;

export interface InviteInfo {
  code: string;
  title: string;
  /** Data marcada (ISO). Só entra no convite se ainda não passou. */
  scheduledFor?: string | null;
}

/** Texto do convite enviado por WhatsApp, e-mail ou compartilhamento do celular. */
export function inviteMessage({ code, title, scheduledFor }: InviteInfo): string {
  const lines = [`Aula ao vivo na Novera: ${title}`];
  if (scheduledFor && Date.parse(scheduledFor) > Date.now()) lines.push(`Quando: ${formatDateTime(scheduledFor)}`);
  lines.push(`Entre pelo link: ${roomLink(code)}`);
  return lines.join('\n');
}

export const whatsappShareUrl = (info: InviteInfo) => `https://wa.me/?text=${encodeURIComponent(inviteMessage(info))}`;

export const emailShareUrl = (info: InviteInfo) =>
  `mailto:?subject=${encodeURIComponent(`Convite: ${info.title}`)}&body=${encodeURIComponent(inviteMessage(info))}`;

/** Menu de compartilhamento do sistema (celulares e alguns navegadores de computador). */
export const canShareNatively = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export async function shareNatively(info: InviteInfo): Promise<void> {
  try {
    await navigator.share({ title: info.title, text: inviteMessage(info) });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return; // a pessoa fechou o menu
    toast('warning', 'Não foi possível abrir o compartilhamento. Use “Copiar link”.');
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function copyRoomLink(code: string): Promise<void> {
  if (await copyText(roomLink(code))) toast('success', 'Link da aula copiado.');
  else toast('warning', `Não foi possível copiar. Link: ${roomLink(code)}`);
}
