/**
 * Códigos de sala no formato `XXXX-XXXX`, com alfabeto sem caracteres
 * ambíguos (sem 0/O, 1/I). 32^8 ≈ 1,1 trilhão de combinações.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function generateRoomCode(randomInt: (maxExclusive: number) => number): string {
  let raw = '';
  for (let i = 0; i < 8; i++) raw += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/** Aceita "k7p2 9qxm", "K7P29QXM", "k7p2-9qxm"... Retorna null se inválido. */
export function normalizeRoomCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 8) return null;
  const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}
