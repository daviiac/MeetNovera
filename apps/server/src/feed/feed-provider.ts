import { readFile, stat } from 'node:fs/promises';
import { feedSchema, type NoveraFeedItem } from '@novera/shared';

export interface FeedProvider {
  getItems(): Promise<NoveraFeedItem[]>;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * Dados de DEMONSTRAÇÃO para desenvolvimento (URLs em .example, domínio reservado).
 * Os eventos são os da Novera, com as artes de exemplo; comunicados e novidades são
 * fictícios. Horários ancorados no início do servidor (reancora a cada 6 dias).
 */
export class DemoFeedProvider implements FeedProvider {
  private anchor: number;

  constructor(private readonly now: () => number = Date.now) {
    this.anchor = now();
  }

  async getItems(): Promise<NoveraFeedItem[]> {
    if (this.now() - this.anchor > 6 * DAY) this.anchor = this.now();
    const at = (offset: number) => new Date(this.anchor + offset).toISOString();
    const published = at(-2 * DAY);
    const base = 'https://novera.example';

    return [
      // Eventos reais da Novera, com as artes de deploy/feed-imagens-exemplo/ (datas e links a confirmar).
      {
        id: 'evento-desafio-21-dias',
        kind: 'event',
        title: 'Desafio dos 21 dias',
        summary: 'Desafio de inglês · 100% online.',
        url: `${base}/eventos/desafio-21-dias`,
        image: 'desafio-21-dias.png',
        publishedAt: at(-3 * DAY),
        priority: 2,
      },
      {
        id: 'evento-reserva-antecipada-2027',
        kind: 'event',
        title: 'Reserva antecipada 2027',
        url: `${base}/eventos/reserva-antecipada-2027`,
        image: 'reserva-antecipada-2027.png',
        publishedAt: at(-2 * DAY - HOUR),
        priority: 1,
      },
      {
        id: 'evento-english-movie-night',
        kind: 'event',
        title: 'English Movie Night',
        url: `${base}/eventos/english-movie-night`,
        image: 'english-movie-night.png',
        publishedAt: at(-2 * DAY),
        priority: 0,
      },
      {
        id: 'demo-an-fisica',
        kind: 'announcement',
        title: 'Novo módulo de Física na sua trilha',
        summary: 'Cinemática com exercícios comentados já está disponível.',
        url: `${base}/comunicados/modulo-fisica`,
        publishedAt: at(-3 * HOUR),
        priority: 2,
      },
      {
        id: 'demo-an-simulados',
        kind: 'announcement',
        title: 'Calendário de simulados atualizado',
        summary: 'Confira as novas datas do 2º ciclo de simulados.',
        url: `${base}/comunicados/calendario-simulados`,
        publishedAt: at(-DAY),
        priority: 1,
      },
      {
        id: 'demo-an-manutencao',
        kind: 'announcement',
        title: 'Manutenção programada no domingo, das 2h às 4h',
        summary: 'A plataforma pode ficar instável durante a janela.',
        url: `${base}/comunicados/manutencao`,
        publishedAt: at(-DAY),
        expiresAt: at(5 * DAY),
        priority: 0,
      },
      {
        id: 'demo-nw-pdf',
        kind: 'news',
        title: 'Materiais das aulas agora em PDF',
        summary: 'Baixe resumos e listas direto da página da aula.',
        url: `${base}/novidades/materiais-pdf`,
        publishedAt: at(-5 * HOUR),
        priority: 1,
      },
      {
        id: 'demo-nw-app',
        kind: 'news',
        title: 'App Novera com modo offline',
        summary: 'Baixe os materiais das aulas e estude sem internet no celular.',
        url: `${base}/novidades/app-offline`,
        publishedAt: at(-2 * DAY),
        priority: 0,
      },
    ];
  }
}

/** Feed real do CMS Novera (JSON `{ items: [...] }`), com cache de 60 s. */
export class HttpFeedProvider implements FeedProvider {
  private cache: { items: NoveraFeedItem[]; at: number } | null = null;

  constructor(
    private readonly url: string,
    private readonly log: (message: string, error?: unknown) => void,
    private readonly ttlMs = 60_000,
  ) {}

  async getItems(): Promise<NoveraFeedItem[]> {
    if (this.cache && Date.now() - this.cache.at < this.ttlMs) return this.cache.items;
    try {
      const res = await fetch(this.url, { signal: AbortSignal.timeout(4_000), headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { items } = feedSchema.parse(await res.json());
      this.cache = { items, at: Date.now() };
      return items;
    } catch (err) {
      this.log('falha ao buscar o feed Novera; usando a última versão válida', err);
      return this.cache?.items ?? [];
    }
  }
}

/**
 * Feed em um arquivo JSON (`{ items: [...] }`) que a equipe Novera edita direto no
 * servidor: opção gratuita enquanto não há API de CMS. Relê só quando o arquivo muda;
 * um arquivo inválido é registrado no log e a última versão válida continua no ar.
 */
export class FileFeedProvider implements FeedProvider {
  private cache: { items: NoveraFeedItem[]; mtimeMs: number } | null = null;

  constructor(
    private readonly path: string,
    private readonly log: (message: string, error?: unknown) => void,
  ) {}

  async getItems(): Promise<NoveraFeedItem[]> {
    try {
      const { mtimeMs } = await stat(this.path);
      if (this.cache?.mtimeMs === mtimeMs) return this.cache.items;
      const { items } = feedSchema.parse(JSON.parse(await readFile(this.path, 'utf8')));
      this.cache = { items, mtimeMs };
      return items;
    } catch (err) {
      this.log(`feed Novera: não foi possível ler ${this.path}; mantendo a última versão válida`, err);
      return this.cache?.items ?? [];
    }
  }
}

/** Lista fixa (testes e produção sem fonte configurada). */
export class StaticFeedProvider implements FeedProvider {
  constructor(private readonly items: NoveraFeedItem[]) {}

  async getItems(): Promise<NoveraFeedItem[]> {
    return this.items;
  }
}
