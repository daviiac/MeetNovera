import { SignJWT, jwtVerify } from 'jose';

export interface SessionClaims {
  /** Id público do participante na sala. */
  identity: string;
  room: string;
  name: string;
}

/**
 * Token de sessão da sala (JWT HS256, 12h). Não carrega papel: o servidor
 * decide a cada ação, comparando a identidade com o anfitrião da sala.
 */
export function createSessionTokens(secret: string) {
  const key = new TextEncoder().encode(secret);

  return {
    async sign(claims: SessionClaims): Promise<string> {
      return new SignJWT({ room: claims.room, name: claims.name })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(claims.identity)
        .setIssuedAt()
        .setExpirationTime('12h')
        .sign(key);
    },

    async verify(token: string): Promise<SessionClaims> {
      const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string' || typeof payload.room !== 'string' || typeof payload.name !== 'string') {
        throw new Error('token de sessão malformado');
      }
      return { identity: payload.sub, room: payload.room, name: payload.name };
    },
  };
}

export type SessionTokens = ReturnType<typeof createSessionTokens>;
