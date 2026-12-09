/**
 * Preferências e chaves guardadas no navegador. Todo acesso é protegido:
 * armazenamento pode estar bloqueado (aba anônima, política do navegador).
 */

function read<T>(storage: () => Storage, key: string, fallback: T): T {
  try {
    const raw = storage().getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(storage: () => Storage, key: string, value: unknown): void {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    /* armazenamento indisponível: segue sem persistir */
  }
}

const local = () => window.localStorage;
const session = () => window.sessionStorage;

/**
 * Id secreto deste cliente (por aba). Em produção, a identidade vem do SSO
 * Novera; em desenvolvimento, cada aba é um participante diferente.
 */
export function getClientId(): string {
  const existing = read<string | null>(session, 'nv.clientId', null);
  if (existing) return existing;
  const id = crypto.randomUUID().replace(/-/g, '');
  write(session, 'nv.clientId', id);
  return id;
}

/**
 * Nome digitado na entrada da sala. Nenhum dado de aluno é gravado: o nome fica só
 * enquanto a aba estiver aberta (para voltar à sala sem digitar de novo) e some ao fechá-la.
 */
export const displayName = {
  get: () => {
    forgetSavedName();
    return read<string>(session, 'nv.name', '');
  },
  set: (name: string) => write(session, 'nv.name', name),
};

/** Versões anteriores guardavam o nome no navegador de forma permanente: apaga. */
function forgetSavedName() {
  try {
    local().removeItem('nv.name');
  } catch {
    /* armazenamento indisponível */
  }
}

export const hostKeys = {
  get: (code: string) => read<Record<string, string>>(local, 'nv.hostKeys', {})[code],
  set: (code: string, key: string) => write(local, 'nv.hostKeys', { ...read(local, 'nv.hostKeys', {}), [code]: key }),
};

export interface ScheduledRoom {
  code: string;
  title: string;
  startsAt: string;
  durationMin: number;
}

export const scheduledRooms = {
  list: (): ScheduledRoom[] => read<ScheduledRoom[]>(local, 'nv.scheduled', []),
  add: (room: ScheduledRoom) =>
    write(local, 'nv.scheduled', [...scheduledRooms.list().filter((r) => r.code !== room.code), room]),
};

export const preference = {
  get: <T,>(key: string, fallback: T) => read<T>(local, `nv.pref.${key}`, fallback),
  set: (key: string, value: unknown) => write(local, `nv.pref.${key}`, value),
};
