import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Id público do participante, derivado do id secreto do cliente.
 * O id público circula para toda a sala; o clientId nunca sai do navegador
 * de origem — conhecer o id público de alguém não permite se passar por ele.
 *
 * Em produção, com SSO Novera, a identidade passa a ser o id da conta.
 */
export function deriveIdentity(secret: string, roomCode: string, clientId: string): string {
  const digest = createHmac('sha256', secret).update(`${roomCode}:${clientId}`).digest('base64url');
  return `p_${digest.slice(0, 20)}`;
}

/** Chave de anfitrião de uso único (192 bits). */
export function generateHostKey(): string {
  return randomBytes(24).toString('base64url');
}

export function hashHostKey(hostKey: string): string {
  return createHash('sha256').update(hostKey).digest('hex');
}

export function hostKeyMatches(hostKey: string, expectedHash: string): boolean {
  const a = Buffer.from(hashHostKey(hostKey), 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
