/**
 * Regras de permissão da sala. Usadas pelo servidor (para impor) e pelo
 * cliente (para decidir o que mostrar). O servidor é sempre a autoridade.
 */

export type Role = 'host' | 'participant';

/**
 * Acesso individual ao quadro:
 * - `default`: segue a regra da sala (`boardOpenToAll`)
 * - `granted`: liberado para esta pessoa
 * - `revoked`: bloqueado para esta pessoa, mesmo com o quadro livre
 */
export type BoardAccess = 'default' | 'granted' | 'revoked';

export interface BoardPolicy {
  boardOpenToAll: boolean;
}

export function roleOf(participantId: string, hostId: string | null): Role {
  return participantId === hostId ? 'host' : 'participant';
}

export function canModerate(role: Role): boolean {
  return role === 'host';
}

export function canDraw(role: Role, access: BoardAccess, policy: BoardPolicy): boolean {
  if (role === 'host') return true;
  if (access === 'granted') return true;
  if (access === 'revoked') return false;
  return policy.boardOpenToAll;
}

/** Autor pode desfazer os próprios traços; anfitrião pode remover qualquer um. */
export function canRemoveStroke(role: Role, actorId: string, strokeAuthorId: string): boolean {
  return role === 'host' || actorId === strokeAuthorId;
}

export function canRaiseHand(role: Role): boolean {
  return role === 'participant';
}
