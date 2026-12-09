import { availableParallelism } from 'node:os';
import { MAX_PARTICIPANTS, RECONNECT_GRACE_MS } from '@novera/shared';

export interface AppConfig {
  port: number;
  host: string;
  sessionSecret: string;
  corsOrigin: string | false;
  maxParticipants: number;
  reconnectGraceMs: number;
  /** Voz e vídeo pelo SFU próprio (mediasoup), dentro deste servidor. */
  media: {
    enabled: boolean;
    /** IP público anunciado aos navegadores. Sem ele, usa o IP do domínio (publicHost). */
    announcedAddress: string | null;
    /** Domínio do site; o IP dele é o endereço anunciado quando announcedAddress não é definido. */
    publicHost: string | null;
    listenIp: string;
    /** Primeira porta (UDP e TCP); cada processo de mídia usa a seguinte. */
    portBase: number;
    workers: number;
  };
  databaseUrl: string | null;
  noveraFeedUrl: string | null;
  /** Arquivo JSON editável com eventos e comunicados (alternativa gratuita a um CMS). */
  noveraFeedFile: string | null;
  isProduction: boolean;
}

const DEV_SECRET = 'novera-dev-secret-nao-use-em-producao-0123456789abcdef';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProduction = env.NODE_ENV === 'production';
  const sessionSecret = env.SESSION_SECRET?.trim() || DEV_SECRET;
  if (isProduction && sessionSecret === DEV_SECRET) {
    throw new Error('SESSION_SECRET é obrigatório em produção.');
  }
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET deve ter pelo menos 32 caracteres.');
  }


  return {
    // PORT é a convenção das plataformas de hospedagem (produção). Em desenvolvimento ela costuma
    // pertencer a outra ferramenta (Vite, preview da IDE), por isso o padrão local é API_PORT.
    port: Number(env.API_PORT ?? (isProduction ? env.PORT : undefined) ?? 4000),
    host: env.HOST ?? '0.0.0.0',
    sessionSecret,
    corsOrigin: env.CORS_ORIGIN?.trim() || false,
    maxParticipants: Math.min(Number(env.MAX_PARTICIPANTS ?? MAX_PARTICIPANTS), MAX_PARTICIPANTS),
    reconnectGraceMs: Number(env.RECONNECT_GRACE_MS ?? RECONNECT_GRACE_MS),
    media: {
      // Testes automatizados não abrem portas de mídia, a menos que peçam.
      enabled: env.MEDIA_ENABLED ? env.MEDIA_ENABLED.trim() !== 'false' : env.NODE_ENV !== 'test',
      announcedAddress: env.MEDIA_ANNOUNCED_IP?.trim() || null,
      publicHost: env.PUBLIC_HOST?.trim() || null,
      // No computador de desenvolvimento, só o próprio computador (evita alerta do firewall).
      listenIp: env.MEDIA_LISTEN_IP?.trim() || (isProduction ? '0.0.0.0' : '127.0.0.1'),
      portBase: Number(env.MEDIA_PORT ?? 7882),
      workers: Math.max(1, Math.min(Number(env.MEDIA_WORKERS ?? (isProduction ? availableParallelism() : 1)), 4)),
    },
    databaseUrl: env.DATABASE_URL?.trim() || null,
    noveraFeedUrl: env.NOVERA_FEED_URL?.trim() || null,
    noveraFeedFile: env.NOVERA_FEED_FILE?.trim() || null,
    isProduction,
  };
}
