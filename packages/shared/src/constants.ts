/** Alunos simultâneos por sala (decisão do cliente: até 50). */
export const MAX_STUDENTS = 50;
/** Conexões simultâneas na sala: os alunos mais o professor (anfitrião). */
export const MAX_PARTICIPANTS = MAX_STUDENTS + 1;

/** Coordenadas lógicas do quadro, independentes de tela e DPI (16:9). */
export const BOARD_WIDTH = 1600;
export const BOARD_HEIGHT = 900;

/** Limites de proteção do quadro em salas grandes. */
export const MAX_STROKES = 5000;
export const MAX_POINTS_PER_STROKE = 4000;
export const MAX_POINTS_PER_BATCH = 256;
export const MAX_STROKE_SIZE = 96;

/** Tempo que um participante desconectado mantém papel, mão e permissões. */
export const RECONNECT_GRACE_MS = 60_000;

/** Duração assumida de um evento Novera sem `endsAt`. */
export const DEFAULT_EVENT_DURATION_MS = 60 * 60_000;
