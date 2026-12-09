import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { normalizeRoomCode, type JoinRoomResponse } from '@novera/shared';
import { ClassroomShell, type MediaPrefs } from '../../features/classroom/ClassroomShell';
import { RoomConnection } from '../../features/classroom/RoomConnection';
import { LeftScreen } from './LeftScreen';
import { Lobby } from './Lobby';

type Phase =
  | { kind: 'lobby' }
  | { kind: 'class'; join: JoinRoomResponse; prefs: MediaPrefs }
  | { kind: 'left'; reason?: string };

/** /sala/:code — antessala → aula → tela de saída. */
export function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = normalizeRoomCode(params.code ?? '');
  const [phase, setPhase] = useState<Phase>({ kind: 'lobby' });

  useEffect(() => {
    document.title = code ? `Aula ${code} · Novera` : 'Novera · Aulas ao vivo';
    return () => {
      document.title = 'Novera · Aulas ao vivo';
    };
  }, [code]);

  const onEnded = useCallback((reason: string) => setPhase({ kind: 'left', reason }), []);
  const onLeave = useCallback(() => setPhase({ kind: 'left' }), []);

  if (!code) return <LeftScreen title="Link inválido" reason="Este endereço não corresponde a nenhuma sala. Confira o código (formato XXXX-XXXX)." />;

  switch (phase.kind) {
    case 'lobby':
      return <Lobby code={code} onJoined={(join, prefs) => setPhase({ kind: 'class', join, prefs })} />;
    case 'class':
      return (
        <RoomConnection sessionToken={phase.join.sessionToken} onEnded={onEnded}>
          <ClassroomShell join={phase.join} prefs={phase.prefs} onLeave={onLeave} />
        </RoomConnection>
      );
    case 'left':
      return (
        <LeftScreen
          title={phase.reason ? 'Você saiu da aula' : 'Até a próxima!'}
          reason={phase.reason ?? 'Você saiu da aula. Se foi sem querer, é só voltar.'}
          onRejoin={() => setPhase({ kind: 'lobby' })}
        />
      );
  }
}
