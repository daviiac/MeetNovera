import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createRoomSchema,
  generateRoomCode,
  MAX_PARTICIPANTS,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type RoomInfoResponse,
} from '@novera/shared';
import { ApiRequestError } from './api-errors';

/**
 * Salas criadas e consultadas direto na Supabase, pelas funções criar_sala e ver_sala
 * (migração 0003). As tabelas ficam fechadas para a chave publicável; só essas funções abrem.
 * O servidor das aulas lê as mesmas tabelas quando a aula começa.
 */

interface RoomRow {
  code: string;
  title: string;
  createdAt: string;
  scheduledFor: string | null;
  durationMin: number | null;
  timezone: string | null;
}

interface DbError {
  code?: string;
  message: string;
}

const ROOM_NOT_FOUND = 'Sala não encontrada. Confira o código.';

/** Número aleatório seguro em [0, max), sem viés. */
function randomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0]! >= limit);
  return buf[0]! % max;
}

function base64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Chave de anfitrião de uso único (192 bits), no mesmo formato que o servidor gera. */
export function newHostKey(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(24)));
}

/** SHA-256 em hexadecimal: só o resumo da chave vai para o banco, nunca a chave. */
export async function sha256Hex(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new ApiRequestError(0, 'INTERNAL', 'Abra o site pelo endereço com https para criar a sala.');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const isoOrNull = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

/** Confere o que o banco devolveu antes de usar. */
function toRoomRow(data: unknown): RoomRow | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const createdAt = isoOrNull(d.createdAt);
  if (typeof d.code !== 'string' || typeof d.title !== 'string' || !createdAt) return null;
  return {
    code: d.code,
    title: d.title,
    createdAt,
    scheduledFor: isoOrNull(d.scheduledFor),
    durationMin: typeof d.durationMin === 'number' ? d.durationMin : null,
    timezone: typeof d.timezone === 'string' ? d.timezone : null,
  };
}

function dbError(error: DbError, fallback: string): ApiRequestError {
  // P0001 = mensagem escrita por nós na função (por exemplo, "O horário agendado já passou.").
  if (error.code === 'P0001') return new ApiRequestError(400, 'INVALID', error.message);
  // Função ou tabela ainda não existe: as tabelas da Supabase não foram criadas.
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || error.code === '42883' || error.code === '42P01') {
    return new ApiRequestError(503, 'INTERNAL', 'O banco das salas ainda não está pronto. Avise a equipe Novera.');
  }
  if (!error.code) return new ApiRequestError(0, 'INTERNAL', 'Sem conexão. Verifique sua internet.');
  return new ApiRequestError(500, 'INTERNAL', fallback);
}

export async function createRoomInSupabase(client: SupabaseClient, input: CreateRoomRequest): Promise<CreateRoomResponse> {
  const parsed = createRoomSchema.safeParse(input);
  if (!parsed.success) throw new ApiRequestError(400, 'INVALID', 'Dados da sala inválidos.');
  const { title, scheduledFor, durationMin, timezone } = parsed.data;

  const hostKey = newHostKey();
  const hostKeyHash = await sha256Hex(hostKey);

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await client.rpc('criar_sala', {
      codigo: generateRoomCode(randomInt),
      chave_hash: hostKeyHash,
      titulo: title || null,
      inicio: scheduledFor ?? null,
      duracao_min: scheduledFor ? (durationMin ?? 60) : null,
      fuso: scheduledFor ? (timezone ?? 'America/Sao_Paulo') : null,
    });
    if (error) throw dbError(error, 'Não foi possível criar a sala. Tente novamente.');
    if (data === null) continue; // código já usado: sorteia outro

    const row = toRoomRow(data);
    if (!row) throw new ApiRequestError(500, 'INTERNAL', 'Não foi possível criar a sala. Tente novamente.');
    return {
      code: row.code,
      title: row.title,
      hostKey,
      scheduledFor: row.scheduledFor,
      durationMin: row.durationMin,
      timezone: row.timezone,
    };
  }
  throw new ApiRequestError(500, 'INTERNAL', 'Não foi possível gerar o código da sala. Tente novamente.');
}

export async function getRoomFromSupabase(client: SupabaseClient, code: string): Promise<RoomInfoResponse> {
  const { data, error } = await client.rpc('ver_sala', { codigo: code });
  if (error) throw dbError(error, 'Erro ao carregar a sala.');
  if (data === null) throw new ApiRequestError(404, 'NOT_FOUND', ROOM_NOT_FOUND);

  const row = toRoomRow(data);
  if (!row) throw new ApiRequestError(500, 'INTERNAL', 'Erro ao carregar a sala.');
  return {
    ...row,
    // Quem está na sala só o servidor das aulas sabe; sem ele no ar, ninguém consegue entrar.
    participantCount: 0,
    capacity: MAX_PARTICIPANTS,
  };
}
