# 03 · Modelo de dados

Fonte da verdade: [`apps/server/prisma/schema.prisma`](../apps/server/prisma/schema.prisma) (PostgreSQL + Prisma).

## Princípio: o que é persistido e o que vive em memória

| Vive **em memória** no servidor (`LiveRoom`) | É **persistido** (PostgreSQL) |
|---|---|
| Quem está conectado agora, estado de mic/câmera | Salas, agendamentos |
| Fila de mãos (timestamps) | Participações e permissões vigentes por sessão |
| Traços em andamento no quadro | Auditoria de moderação |
| Modo do palco (vídeos/quadro) | Feed Novera, transcrições, snapshots do quadro |

O estado vivo muda dezenas de vezes por segundo e só faz sentido durante a aula. Gravar cada mudança no banco seria caro e inútil. O que precisa sobreviver é gravado de forma assíncrona: snapshots do quadro, auditoria e fechamento da sessão.

## Diagrama

```mermaid
erDiagram
  User ||--o{ Room : "cria"
  User ||--o{ Schedule : "agenda"
  User ||--o{ SessionParticipant : "participa"

  Room ||--o{ Schedule : "tem"
  Room ||--o{ ClassSession : "acontece em"
  Schedule ||--o{ ClassSession : "realiza"

  ClassSession ||--o{ SessionParticipant : "tem"
  ClassSession ||--o{ ModerationEvent : "audita"
  ClassSession ||--o{ Transcript : "transcreve"
  ClassSession ||--o{ BoardSnapshot : "salva quadro"

  Room {
    string code UK "XXXX-XXXX"
    string title
    string hostKeyHash "SHA-256"
    string hostIdentity "anfitrião atual"
    int maxParticipants "51 (50 alunos + professor)"
    bool boardOpenToAllDefault
    string themeId
  }
  Schedule {
    datetime startsAt
    int durationMin
    string timezone
    datetime canceledAt
  }
  ClassSession {
    enum status "LIVE | ENDED"
    datetime startedAt
    datetime endedAt
    int peakParticipants
  }
  SessionParticipant {
    string identity "id público"
    string displayName
    enum role "HOST | PARTICIPANT"
    enum boardAccess "DEFAULT | GRANTED | REVOKED"
    bool videoBlocked
    bool micBlocked
    datetime joinedAt
    datetime leftAt
  }
  ModerationEvent {
    string actorIdentity
    string targetIdentity
    enum action
    json payload
  }
  NoveraFeedItem {
    enum kind "EVENT | ANNOUNCEMENT | NEWS"
    string title
    string url "http(s)"
    datetime startsAt
    datetime endsAt
    datetime expiresAt
    int priority
  }
  Transcript {
    string language "pt-BR"
    string provider "faster-whisper"
    enum status "PENDING | PROCESSING | READY | FAILED"
    string storageKey "WebVTT/JSON"
  }
  BoardSnapshot {
    int version
    int strokeCount
    json data
  }
```

## Entidades

### Salas e agendamentos
- **Room** é o "endereço" da aula: código e link fixos. Pode ser reutilizada, por exemplo pela mesma turma toda semana.
  - `hostKeyHash` guarda o hash da chave de anfitrião de uso único (fluxo sem login). Com SSO Novera, o anfitrião inicial é `createdById`.
  - `hostIdentity` é o anfitrião: quem criou a sala, gravado uma única vez. Não existe transferência.
- **Schedule** é uma aula agendada (`startsAt` + `durationMin` + `timezone`). Ter vários por sala permite turmas recorrentes sem gerar links novos. Cancelar preenche `canceledAt` (exclusão lógica).
- **ClassSession** é a aula que de fato aconteceu. É a âncora de presença, transcrição e quadro. Liga-se ao `Schedule` quando começou a partir de um agendamento.

### Participantes e permissões
- **SessionParticipant** registra presença (`joinedAt`/`leftAt`) e o **estado de permissão vigente**:
  - `role`: `HOST` ou `PARTICIPANT` (exatamente um `HOST` ativo por sessão).
  - `boardAccess`: `DEFAULT` segue `boardOpenToAll` da sala, `GRANTED` libera e `REVOKED` bloqueia. Esse terceiro estado permite "quadro livre para todos, menos fulano". A regra fica em `packages/shared/src/permissions.ts`:
    ```
    podeDesenhar = anfitrião
                 || boardAccess == GRANTED
                 || (boardOpenToAll && boardAccess != REVOKED)
    ```
  - `videoBlocked` e `micBlocked`: câmera e microfone bloqueados pelo anfitrião. O SFU consulta esse estado a cada pedido de transmissão e recusa enquanto durar o bloqueio.
- **ModerationEvent** é a trilha de auditoria append-only de cada ação do anfitrião: silenciar, bloquear microfone ou câmera, liberar quadro etc. Ela responde a dúvidas como "quem silenciou a turma às 19h12?".

### Eventos Novera
- **NoveraFeedItem** alimenta as bordas e a aba de novidades:
  - `EVENT` aparece na borda esquerda e na aba, com contagem regressiva até `startsAt` e "AO VIVO" até `endsAt` (padrão de 60 min quando não informado).
  - `ANNOUNCEMENT` aparece na borda direita.
  - `NEWS` aparece na seção Novidades da aba.
  - Um item sai do ar automaticamente quando passa de `expiresAt` ou, se for evento, quando termina. `priority` ordena os destaques.
  - `externalId` permite sincronizar com o CMS da Novera. O servidor já aceita um feed externo via `NOVERA_FEED_URL` ou um arquivo JSON editável via `NOVERA_FEED_FILE` (opção gratuita enquanto não há API).

### Transcrições
- **Gravação de vídeo está fora do escopo** (decisão do cliente), então não há tabela de gravações.
- **Transcript** guarda o idioma, o provedor (faster-whisper, auto-hospedado) e o arquivo WebVTT/JSON gerado no disco do servidor. É ligada à `ClassSession`. O status vai de `PENDING` (aula terminou) a `PROCESSING` e `READY`. O áudio usado para transcrever é apagado ao final.

### Quadro
- **BoardSnapshot** guarda versões periódicas do quadro (lista de traços em coordenadas lógicas 1600×900). Até ~256 KB fica em `data`; acima disso, vai para um arquivo comprimido no disco do servidor (`storageKey`).

## Formato de um traço (contrato do quadro)

```ts
interface Stroke {
  id: string;          // gerado no cliente (UUID)
  authorId: string;    // identidade pública do autor
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;       // #RRGGBB
  size: number;        // espessura em unidades lógicas
  points: number[];    // [x0, y0, x1, y1, ...] em 0..1600 × 0..900
  done: boolean;
}
```

## Fase 2 (fora do escopo desta base, já previsto no desenho)
Tabelas adicionais quando chat, enquetes, tarefas e breakouts forem implementados: `ChatMessage`, `Poll`/`PollOption`/`PollVote`, `Question`, `Task`/`TaskSubmission`, `BreakoutRound`/`BreakoutGroup`/`BreakoutAssignment`. Todas penduradas em `ClassSession`.
