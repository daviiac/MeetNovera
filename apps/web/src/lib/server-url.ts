import { serverOrigin } from './server-origin';

/** Origem do servidor das aulas; vazia quando é o mesmo endereço do site. Validada na compilação. */
export const SERVER_ORIGIN = serverOrigin(import.meta.env.VITE_SERVER_URL as string | undefined);

/** Endereço completo de um caminho do servidor, por exemplo "/api/rooms". */
export const serverUrl = (path: string) => `${SERVER_ORIGIN}${path}`;
