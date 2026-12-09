import type {
  ApiError,
  CreateRoomRequest,
  CreateRoomResponse,
  JoinRoomRequest,
  JoinRoomResponse,
  NoveraFeed,
  RoomInfoResponse,
} from '@novera/shared';
import { serverUrl } from './server-url';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError['error'],
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(serverUrl(path), {
      ...init,
      // Só pedidos com corpo levam content-type: assim as consultas (GET) não exigem a
      // checagem extra do navegador quando o servidor fica em outro endereço (site na Vercel).
      headers: init?.body ? { 'content-type': 'application/json', ...init.headers } : init?.headers,
    });
  } catch {
    throw new ApiRequestError(0, 'INTERNAL', 'Sem conexão com o servidor. Verifique sua internet.');
  }
  const body = await res.json().catch(() => null);
  // Resposta sem JSON = o endereço não é o servidor das aulas (por exemplo, VITE_SERVER_URL
  // provisório apontando para o próprio site enquanto o servidor não está no ar).
  if (res.ok && body === null) {
    throw new ApiRequestError(0, 'INTERNAL', 'O servidor das aulas ainda não está no ar. Tente mais tarde.');
  }
  if (!res.ok) {
    const err = body as ApiError | null;
    throw new ApiRequestError(res.status, err?.error ?? 'INTERNAL', err?.message ?? 'Algo deu errado. Tente novamente.');
  }
  return body as T;
}

export const api = {
  createRoom: (input: CreateRoomRequest) =>
    request<CreateRoomResponse>('/api/rooms', { method: 'POST', body: JSON.stringify(input) }),
  getRoom: (code: string) => request<RoomInfoResponse>(`/api/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string, input: JoinRoomRequest) =>
    request<JoinRoomResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getFeed: () => request<NoveraFeed>('/api/novera/feed'),
};
