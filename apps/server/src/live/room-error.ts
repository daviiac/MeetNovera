import type { ErrorCode } from '@novera/shared';

/** Erro de regra de negócio da sala; vira `{ ok: false, error }` no ack. */
export class RoomError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'RoomError';
  }
}
