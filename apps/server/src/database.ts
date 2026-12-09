import { PrismaClient } from '@prisma/client';
import { DatabaseFeedProvider } from './feed/database-feed-provider';
import { PrismaRoomRepository } from './rooms/prisma-room-repository';

/**
 * Banco PostgreSQL (Supabase): salas, agenda e eventos/comunicados, numa única conexão.
 * Carregado só quando DATABASE_URL está definido. Nenhum dado de aluno vai para o banco.
 */
export function connectDatabase(supabaseUrl: string | null, log: (message: string, error?: unknown) => void) {
  const db = new PrismaClient();
  return {
    rooms: new PrismaRoomRepository(db),
    feed: DatabaseFeedProvider.fromPrisma(db, supabaseUrl, log),
    close: () => db.$disconnect(),
  };
}
