# 03 · Modelo de dados

Fonte da verdade: [`apps/server/prisma/schema.prisma`](../apps/server/prisma/schema.prisma) (PostgreSQL na Supabase, com Prisma).

## Princípio: nenhum dado de aluno é gravado

Decisão do cliente (09/12/2026): nada sobre os alunos vai para o banco, para arquivo ou para log, e não há fotos. O banco guarda só o que a professora e a equipe Novera criam.

| Vive **só em memória** no servidor das aulas (`LiveRoom`), durante a aula | É **gravado** no banco (Supabase) |
|---|---|
| Quem está na sala (nome e papel), estado de microfone e câmera | Salas (código, título) e agenda, criadas pela professora |
| Fila de mãos levantadas | Eventos e comunicados da Novera |
| Permissões: quadro liberado, microfone ou câmera bloqueados | |
| Traços do quadro e modo do palco (vídeos ou quadro) | |

Quando a sala esvazia, o estado vivo é apagado. Se o servidor reiniciar no meio da aula, todos reconectam e o quadro recomeça em branco.

## Diagrama

```mermaid
erDiagram
  Room ||--o{ Schedule : "agenda"
  Room {
    string id PK
    string code UK "XXXX-XXXX"
    string title
    string hostKeyHash "hash da chave de anfitrião"
    string hostIdentity "id opaco da professora"
    int maxParticipants
    bool boardOpenToAllDefault
    enum status
  }
  Schedule {
    string id PK
    string roomId FK
    timestamptz startsAt
    int durationMin
    string timezone
    timestamptz canceledAt
  }
  eventos_e_comunicados {
    string id PK
    bool ativo
    enum tipo "evento, comunicado, novidade"
    string titulo
    string resumo
    string link
    string arte "arquivo no bucket eventos"
    timestamptz inicio
    timestamptz fim
    timestamptz publicado_em
    timestamptz expira_em
    int prioridade
  }
```

## Entidades

### Salas e agendamentos
- **Room** é o "endereço" da aula: código e link fixos. Pode ser reutilizada, por exemplo pela mesma turma toda semana.
  - `hostKeyHash` guarda só o hash da chave de anfitrião de uso único. A chave fica no navegador de quem criou a sala.
  - `hostIdentity` é a professora que criou a sala (um id opaco), gravado uma única vez. Não existe transferência.
- **Schedule** é uma aula agendada (`startsAt` + `durationMin` + `timezone`). Ter vários por sala permite turmas recorrentes sem gerar links novos. Cancelar preenche `canceledAt`.

### Permissões (só em memória)
Cada participante tem, enquanto está na sala:
- `role`: anfitrião (quem criou a sala) ou participante.
- `boardAccess`: `default` segue o "quadro livre para todos" da sala, `granted` libera e `revoked` bloqueia. Esse terceiro estado permite "quadro livre para todos, menos fulano". A regra fica em `packages/shared/src/permissions.ts`:
  ```
  podeDesenhar = anfitrião
               || boardAccess == granted
               || (boardOpenToAll && boardAccess != revoked)
  ```
- `videoBlocked` e `micBlocked`: câmera e microfone bloqueados pelo anfitrião. O SFU consulta esse estado a cada pedido de transmissão e recusa enquanto durar o bloqueio.

### Eventos e comunicados (`eventos_e_comunicados`)
A equipe edita a tabela direto no painel da Supabase, por isso ela e as colunas têm nomes em português e valores padrão. No código, o modelo se chama `NoveraFeedItem`. Passo a passo: [06 · Supabase](06-banco-na-supabase.md#editar-eventos-e-comunicados).
- `tipo = evento` aparece na borda esquerda e na aba, com contagem regressiva até `inicio` e "AO VIVO" até `fim` (60 min quando não informado).
- `tipo = comunicado` aparece na borda direita.
- `tipo = novidade` aparece na seção Novidades da aba.
- Um item sai do ar sozinho quando passa de `expira_em` ou, se for evento, quando termina. `prioridade` ordena os destaques. `ativo` desmarcado esconde sem apagar.
- `arte` guarda o nome do arquivo no bucket público `eventos` do Storage; o servidor monta o endereço completo.

### Proteção
- Todas as tabelas têm **RLS** ligado. O servidor das aulas conecta como dono das tabelas e o painel continua editando normalmente.
- `Room`, `Schedule` e `_prisma_migrations` não têm política nem permissão para a API pública da Supabase: ficam fechadas.
- O site cria e consulta salas sem o servidor das aulas pelas funções `criar_sala` e `ver_sala` (migração `0003_site_cria_salas`). Só elas são liberadas para a chave publicável. Elas rodam com a permissão do dono das tabelas (`SECURITY DEFINER`, `search_path` vazio) e:
  - `criar_sala` confere código, título, horário e o hash da chave antes de gravar, só insere sala nova (nunca muda nem apaga) e aceita no máximo 30 salas por minuto no total. O código é sorteado no navegador; se já existir, o site sorteia outro.
  - `ver_sala` devolve só código, título, criação e a próxima aula agendada, nunca `hostKeyHash` nem `hostIdentity`.
- `eventos_e_comunicados` é a única aberta para o site, só para leitura (`SELECT`) e só nas linhas com `ativo = true` (política `site_le_eventos_ativos`, migração `0002_site_le_eventos`). A chave publicável não grava nem apaga nada.
- A migração inicial deixa o banco no horário de Brasília, para a equipe digitar datas sem fazer conta de fuso. As colunas são `timestamptz`, então o servidor não depende disso.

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

Os traços existem só na memória do servidor durante a aula.

## Recursos futuros
Se chat, enquetes ou grupos forem feitos, eles seguem a mesma regra: existem só durante a aula, sem tabelas com dados de alunos. Tarefas com entrega e transcrição ficam de fora, porque gravariam trabalhos e falas dos alunos.
