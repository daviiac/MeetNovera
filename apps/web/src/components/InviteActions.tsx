import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Share2 } from 'lucide-react';
import {
  canShareNatively,
  copyText,
  emailShareUrl,
  roomLink,
  shareNatively,
  whatsappShareUrl,
  type InviteInfo,
} from '../lib/room-link';
import { Button, LinkButton } from './Button';
import { toast } from './Toaster';
import s from './invite.module.css';

/** Link da aula e as formas de enviá-lo: copiar, WhatsApp, e-mail e o menu do celular. */
export function InviteActions({ autoFocus, ...info }: InviteInfo & { autoFocus?: boolean }) {
  const link = roomLink(info.code);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    if (await copyText(link)) {
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2500);
    } else {
      inputRef.current?.select();
      toast('warning', 'Não foi possível copiar automaticamente. O link está selecionado: use Ctrl+C.');
    }
  }

  return (
    <div className={s.invite}>
      <input
        ref={inputRef}
        className={s.link}
        value={link}
        readOnly
        aria-label="Link da aula"
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className={s.buttons}>
        <Button size="sm" icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copy} autoFocus={autoFocus}>
          {copied ? 'Link copiado' : 'Copiar link'}
        </Button>
        <LinkButton
          variant="secondary"
          size="sm"
          icon={<MessageCircle size={16} />}
          href={whatsappShareUrl(info)}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp
        </LinkButton>
        <LinkButton variant="secondary" size="sm" icon={<Mail size={16} />} href={emailShareUrl(info)}>
          E-mail
        </LinkButton>
        {canShareNatively() && (
          <Button variant="ghost" size="sm" icon={<Share2 size={16} />} onClick={() => void shareNatively(info)}>
            Mais opções
          </Button>
        )}
      </div>
      <span className={s.live} aria-live="polite">
        {copied ? 'Link da aula copiado.' : ''}
      </span>
    </div>
  );
}
