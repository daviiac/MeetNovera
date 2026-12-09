import type { ApiError } from '@novera/shared';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError['error'],
    message: string,
  ) {
    super(message);
  }
}

/**
 * O servidor das aulas não respondeu: sem internet ("sem-conexao") ou servidor ainda
 * não está no ar ("fora-do-ar"). Nesses casos o site cria e consulta salas direto na Supabase.
 */
export class ServerOfflineError extends ApiRequestError {
  constructor(
    readonly reason: 'sem-conexao' | 'fora-do-ar',
    message: string,
  ) {
    super(0, 'INTERNAL', message);
  }
}
