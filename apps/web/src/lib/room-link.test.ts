import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emailShareUrl, inviteMessage, whatsappShareUrl } from './room-link';

describe('convite da aula', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { location: { origin: 'https://aulas.exemplo.com.br' } });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('leva o título e o link da sala', () => {
    expect(inviteMessage({ code: 'ABCD-EFGH', title: 'Redação' })).toBe(
      'Aula ao vivo na Novera: Redação\nEntre pelo link: https://aulas.exemplo.com.br/sala/ABCD-EFGH',
    );
  });

  it('mostra a data só se a aula ainda não começou', () => {
    const future = inviteMessage({ code: 'ABCD-EFGH', title: 'Redação', scheduledFor: '2027-01-12T12:00:00Z' });
    const past = inviteMessage({ code: 'ABCD-EFGH', title: 'Redação', scheduledFor: '2027-01-09T12:00:00Z' });
    expect(future).toContain('Quando: ');
    expect(past).not.toContain('Quando: ');
  });

  it('codifica o texto para WhatsApp e e-mail', () => {
    const info = { code: 'ABCD-EFGH', title: 'Física & Química' };
    const wa = new URL(whatsappShareUrl(info));
    expect(wa.origin).toBe('https://wa.me');
    expect(wa.searchParams.get('text')).toBe(inviteMessage(info));

    const mail = emailShareUrl(info);
    expect(mail.startsWith('mailto:?subject=')).toBe(true);
    expect(decodeURIComponent(mail)).toContain('Convite: Física & Química');
    expect(mail).not.toContain('&body=Aula ao vivo'); // corpo codificado
  });
});
