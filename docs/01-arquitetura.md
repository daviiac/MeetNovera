# 01 · Arquitetura

Plataforma de aulas ao vivo do ecossistema Novera ("Novera Aulas"). Este documento define os blocos do sistema, as tecnologias escolhidas e o porquê de cada escolha.

> **Decisões do cliente** que moldam esta arquitetura:
> - **Escopo (09/12/2026):** assistir às aulas, interação dos alunos na aula e a professora compartilhando o material em tempo real. Nada além disso.
> - **Nenhum dado de aluno é gravado (09/12/2026),** em lugar nenhum, e não há fotos. Nomes, presença, mãos levantadas, quadro, voz e câmeras existem só durante a aula, na memória do servidor.
> - **Hospedagem (09/12/2026):** site na **Vercel**; salas, agenda e eventos na **Supabase**; o servidor gratuito da **Oracle Cloud Always Free** (2 núcleos ARM, 12 GB, 10 TB de tráfego por mês) fica só com a voz, o vídeo e o canal ao vivo.
> - Até **50 alunos simultâneos** por sala, mais o professor (08/12/2026).
> - **Sem gravação de vídeo** da aula (08/12/2026).
> - **Sem LiveKit e sem API externa de mídia (08/12/2026):** a voz e o vídeo passam por um SFU próprio (mediasoup) dentro do servidor das aulas.

## Visão geral

```mermaid
flowchart LR
  subgraph Cliente["Navegador (aluno / professor)"]
    UI["App web React<br/>sala, quadro, moderação, bordas Novera"]
    MSC["mediasoup-client<br/>WebRTC + simulcast"]
    SIO["socket.io-client<br/>canal de aplicação"]
  end

  VER["Vercel<br/>páginas do site"]

  subgraph Servidor["Servidor das aulas · Oracle Always Free"]
    CAD["Caddy<br/>HTTPS automático, proxy"]
    subgraph App["Serviço de aplicação (Node.js)"]
      API["HTTP Fastify<br/>salas, agendamento, entrada, feed"]
      RT["Realtime Socket.IO<br/>estado vivo da sala (só em memória)"]
      DOM["Domínio LiveRoom<br/>participantes, mãos, quadro, permissões"]
      SFU["SFU próprio (mediasoup)<br/>50 alunos + professor"]
    end
  end

  subgraph SB["Supabase"]
    PG[("PostgreSQL<br/>salas, agenda, eventos")]
    ST["Storage<br/>artes dos eventos"]
  end

  UI -- "HTTPS" --> VER
  UI --> MSC & SIO
  MSC <-- "voz e vídeo (UDP ou TCP 7882–7883)" --> SFU
  SIO <-- "WebSocket: sala + sinalização da mídia" --> CAD --> RT
  UI -- "HTTPS (API)" --> CAD --> API
  UI -- "artes" --> ST
  RT --> DOM --> SFU
  RT --> SFU
  API --> PG
```

O sistema separa **dois planos**:

| Plano | O que trafega | Tecnologia | Por quê |
|---|---|---|---|
| **Mídia** | áudio e vídeo | WebRTC via **SFU próprio (mediasoup)**, sinalizado pelo canal de aplicação | Encaminhar (não mixar) streams é o modelo que mantém uma turma inteira com latência < 300 ms sem sobrecarregar a internet dos alunos. |
| **Aplicação** | estado da sala, quadro, mãos, moderação | **Socket.IO** sobre WebSocket, servidor autoritativo | Toda regra de permissão é validada no servidor, com ordenação garantida por conexão e reconexão automática. |

Manter os planos separados permite evoluir cada um sem afetar o outro. O quadro, por exemplo, não depende do SFU estar de pé.

## Escolhas de tecnologia

### Front-end: React 18 + TypeScript + Vite
- A sala é um SPA de tempo real: não há ganho de SSR em uma tela que só existe com sessão ativa. O Vite dá build rápido e HMR.
- **CSS Modules + tokens CSS** (variáveis em `apps/web/src/styles/tokens.css`) garantem a identidade visual própria, sem kit de UI de terceiros.
- **Zustand** guarda o estado reativo da sala (participantes e flags). O quadro fica **fora do React**: o `BoardModel` é mutável e renderiza em `<canvas>` por `requestAnimationFrame`, para que centenas de pontos por segundo não disparem re-render.
- **mediasoup-client** cuida do WebRTC no navegador (envio, recebimento, simulcast). Toda a interface de vídeo é própria.
- A página da sala (que carrega o cliente de mídia) fica em um pacote separado, então a tela inicial abre rápido.

### Back-end: Node.js 22 + Fastify + Socket.IO
- O mesmo TypeScript no cliente e no servidor. O pacote `@novera/shared` define o **protocolo tipado** (eventos, payloads, schemas Zod e regras de permissão) e é usado pelos dois lados, o que elimina divergência de contrato.
- O Fastify cuida do HTTP (salas, agendamento, entrada, feed); o Socket.IO roda no mesmo servidor HTTP.
- **Servidor autoritativo:** o cliente pede, o servidor valida (Zod + regras em `LiveRoom`) e só então difunde. Um cliente adulterado não consegue desenhar sem permissão, se promover a anfitrião ou silenciar alguém.
- O transporte é **só WebSocket** (sem long-polling).

### Mídia: SFU próprio com mediasoup (open source, ISC), sem serviço externo
O cliente decidiu não usar o LiveKit. A voz e o vídeo passam por um **SFU próprio** montado com o **mediasoup**, uma biblioteca que roda **dentro do servidor da plataforma** (`apps/server/src/media/sfu.ts`):
- **Um processo de mídia por núcleo** (2 na Oracle). Cada sala vive inteira em um deles e usa uma porta: 7882 e 7883, em UDP e TCP.
- **Sinalização pelo próprio Socket.IO da aula** (`media:*` em `packages/shared/src/protocol.ts`): não há servidor de sinalização à parte nem token de mídia. A conexão já autenticada da sala é a credencial.
- **Sem STUN/TURN de terceiros:** o servidor tem IP público e o anuncia aos navegadores (o IP do domínio, ou `MEDIA_ANNOUNCED_IP`). O navegador fala direto com ele.
- **Fluxo:** cada aba abre uma conexão de envio e uma de recebimento. Ao ligar o microfone ou a câmera, o navegador cria uma *transmissão*; o SFU entrega uma *recepção* (começa pausada) a cada pessoa na sala. O áudio liga na hora; o vídeo liga quando o tile está na tela.

Alternativas avaliadas:

| Opção | Prós | Contras | Veredito |
|---|---|---|---|
| **mediasoup** | Muito eficiente (C++), controle total, sem processo à parte nem API externa, binário pronto para ARM | Sinalização e regras de sala ficam por nossa conta (já temos o canal Socket.IO e o `LiveRoom`) | **Escolhido** |
| LiveKit | SFU pronto | Recusado pelo cliente | Descartado |
| Janus / Jitsi | Maduros | Jitsi já é um produto completo (difícil ter identidade própria e a nossa moderação); Janus exige muito código de plugin | Descartados |
| Mesh P2P | Sem servidor de mídia | Inviável acima de ~6 pessoas: cada aluno enviaria o vídeo para todos | Descartado |

#### Como uma turma de 50 cabe em 2 núcleos
1. **Simulcast** (3 camadas: 180p/360p/540p) em cada câmera publicada. O SFU entrega a cada aluno só a camada que cabe no tile dele.
2. **Só o que está na tela:** cada vídeo informa ao servidor se está visível (e se a aba está aberta) e a altura exibida. Vídeo fora da tela fica **pausado no servidor**, sem gastar banda; tile pequeno recebe 180p. A grade é paginada em até 25 tiles por página (9 no celular).
3. **Áudio com DTX:** microfones em silêncio quase não enviam pacotes. Microfone desligado fica pausado. Por padrão, alunos entram com microfone e câmera desligados.
4. **Quem está falando:** o SFU mede o volume das vozes (`AudioLevelObserver`) e avisa a sala só quando muda, para o anel de destaque dos tiles.
5. **Limite duro** de 51 conexões por sala (50 alunos + professor), aplicado na entrada (`POST /api/rooms/:code/join` → `409 ROOM_FULL`). `MAX_PARTICIPANTS` só pode reduzir esse número.

**Dimensionamento:** cada aluno recebe o professor (~1 Mbps) e poucas miniaturas, cerca de 1,3 Mbps. Uma turma cheia gera ~65 Mbps de saída, ou **~30 GB por hora de aula**. Os 10 TB mensais do plano gratuito cobrem mais de 300 horas de aula por mês. O processamento do SFU é encaminhamento de pacotes (sem transcodificação), compatível com 2 núcleos ARM para uma turma com voz de todos, câmera do professor e algumas câmeras de alunos. **Esta é uma estimativa:** precisa ser confirmada em um ensaio com carga antes da primeira turma cheia.

### Sincronização do quadro: log de operações autoritativo (não CRDT)
- O quadro é **append-only por natureza**: cada traço pertence a um autor e não há edição concorrente do mesmo objeto. Um CRDT (Yjs/Automerge) resolveria um problema que não temos e complicaria a checagem de **permissão por operação**.
- **Protocolo** (`packages/shared/src/protocol.ts`): `board:begin` → `board:extend` (lotes a ~30 Hz) → `board:end`, além de `board:remove` (desfazer) e `board:clear` (só o anfitrião).
- **Coordenadas lógicas** 1600×900, independentes de tela e DPI. Cada cliente escala para o seu canvas.
- **Ordem canônica = ordem de conclusão do traço.** Traços em andamento são desenhados por cima do bitmap já consolidado, então todos os clientes convergem para a mesma imagem.
- **Quem entra atrasado** recebe um snapshot completo (traços concluídos + em andamento) no `room:snapshot`.
- **Limites** contra abuso: 5.000 traços por quadro, 4.000 pontos por traço, *token bucket* por conexão.
- **Sem persistência:** o quadro existe só durante a aula (nenhum dado de aluno é gravado). Se o servidor reiniciar no meio da aula, o quadro recomeça em branco.

### Moderação: aplicada em duas camadas
Toda ação do anfitrião passa pelo `LiveRoom` (estado e difusão) **e** pelo `MediaGateway` (imposição no SFU):

| Ação | Camada de aplicação | Camada de mídia (SFU próprio) |
|---|---|---|
| Silenciar todos | `mod:force-mute` para os alunos + estado `mic=false` | A transmissão do microfone é **pausada no servidor**; o aluno pode religar |
| Bloquear microfone (de um ou da turma) | `micBlocked=true` (`micsLocked` para a turma, vale para quem entrar depois); o cliente desliga e trava o microfone | A transmissão do microfone é **encerrada**, e o SFU **recusa** novo microfone enquanto durar o bloqueio. *Chamar* uma mão levantada libera o microfone daquele aluno |
| Bloquear vídeo (de um ou da turma) | `videoBlocked=true` (`camerasLocked` para a turma); o cliente desliga e trava a câmera | A transmissão da câmera é **encerrada**, e o SFU **recusa** nova câmera enquanto durar o bloqueio (consulta a regra da sala a cada pedido) |
| Liberar o quadro | `boardAccess` / `boardOpenToAll` | (não se aplica) |

**Anfitrião fixo:** só quem criou a sala (com a chave de anfitrião) é anfitrião, e o papel não muda durante a aula: não existe transferência. Se ele cair ou sair, o papel continua com ele e volta quando ele entra de novo pelo mesmo navegador.

Assim, mesmo um cliente modificado que ignore o evento de aplicação fica mudo ou sem câmera no SFU. Cada pessoa só mexe nas próprias conexões (verificado pelo servidor).

### Gravação de vídeo: fora do escopo
Por decisão do cliente, a aula **não é gravada em vídeo**. Isso também tira do servidor o componente mais pesado (um compositor que renderiza a sala e codifica vídeo), que não caberia em 2 núcleos durante a aula.

### Transcrição automática: fora do escopo
Transcrever a aula gravaria a fala dos alunos, o que contraria a decisão de não gravar nenhum dado de aluno (09/12/2026).

### Cancelamento de ruído
1. **Navegador (já implementado):** restrições WebRTC `noiseSuppression`, `echoCancellation` e `autoGainControl` na captura (`useClassroomMedia`), com um interruptor na antessala.
2. **Reforço open source:** RNNoise (WASM em AudioWorklet) aplicado à trilha do microfone antes do envio. Roda no dispositivo do aluno, sem custo de servidor.

Filtros pagos (como o Krisp) ficam de fora.

### Breakouts e salas de conversação em grupo
- Cada grupo é uma **sala de mídia própria no SFU** (`CODIGO~g1`, `~g2`...) com seu próprio estado de sala. O cliente troca de sala de mídia pelo mesmo canal, sem recarregar a página.
- O anfitrião cria a rodada (N grupos, distribuição automática ou manual, cronômetro), pode visitar grupos, enviar aviso a todos e "chamar todos de volta".
- O quadro de cada grupo é um `Board` independente e pode ser trazido para a sala principal ao final.
- Os grupos somam no máximo os mesmos 50 alunos, então não aumentam a carga do servidor.

### Chat, atividades, enquetes, perguntas e tarefas
- Se forem feitos, são recursos do **canal de aplicação**: eventos Socket.IO com validação Zod, **só na memória durante a aula**. Nada é gravado.
- O chat é limitado por taxa, com moderação (apagar mensagem, pausar chat).
- Enquetes e perguntas usam votos agregados no servidor, e só o agregado é difundido. Isso evita um evento por voto para cada aluno.
- Tarefas com entrega ficam de fora: gravariam trabalhos dos alunos.

### Fundos temáticos por estação e datas festivas
- O registro de temas fica no `@novera/shared`, com regras de data **para o hemisfério sul** (verão em dez–mar). O Carnaval é calculado a partir da Páscoa (Páscoa − 47 dias); também entram Festa Junina, Dia do Professor e Natal.
- O anfitrião escolhe o tema entre os sugeridos para a data ou qualquer outro. A escolha é difundida como `room.themeId`.
- "Interativo" significa uma camada leve de partículas (canvas) **apenas no fundo e nas margens**, nunca sobre vídeo ou quadro. Ela é desativada com `prefers-reduced-motion` e em dispositivos fracos.

### Salas sem o servidor das aulas
Criar, agendar e abrir uma sala vão primeiro ao servidor das aulas. Se ele não responder (por exemplo, o site na Vercel antes da Oracle estar no ar), o site faz o mesmo direto na Supabase, com a chave publicável, pelas funções `criar_sala` e `ver_sala` (migração `0003_site_cria_salas`). A chave de anfitrião é sorteada no navegador e só o hash dela vai para o banco, como no servidor. Entrar na aula continua exigindo o servidor das aulas, porque voz, vídeo e quadro vivem nele; sem ele, a antessala avisa que o servidor não está no ar. O cliente da Supabase só é baixado quando o servidor não responde.

### Eventos e comunicados Novera
**No site (Vercel):** quando `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` estão definidas, o navegador lê a tabela `eventos_e_comunicados` direto da Supabase (`@supabase/supabase-js`, sem login e sem guardar sessão), a cada 2 minutos. Assim as bordas funcionam mesmo sem o servidor das aulas. A chave publicável só lê as linhas ativas dessa tabela (permissão `SELECT` e política de RLS da migração `0002_site_le_eventos`); salas e agenda continuam fechadas. Se a Supabase falhar, o site pede ao servidor das aulas.

**No servidor das aulas**, estas fontes, nesta ordem:
1. **API do CMS Novera** (`NOVERA_FEED_URL`), com cache de 60 s.
2. **Tabela `eventos_e_comunicados` na Supabase**, editada pela equipe no painel (Table Editor), com cache de 60 s. A coluna `arte` guarda o nome do arquivo no bucket público `eventos` do Storage, e o servidor monta o endereço completo. Linhas inválidas ficam de fora e vão para o log; se o banco falhar, a última versão válida continua no ar.
3. **Arquivo JSON** (`NOVERA_FEED_FILE`), para instalações sem banco.
4. **Demonstração**, só em desenvolvimento. Em produção, sem fonte configurada, as bordas ficam vazias em vez de mostrar dados fictícios.

## Implantação: Vercel, Supabase e um servidor gratuito

```mermaid
flowchart LR
  U[Alunos e professores] -- "HTTPS (páginas)" --> V[Vercel]
  U -- "HTTPS 443: /api, /socket.io (inclui sinalização da mídia)" --> C[Caddy · Oracle]
  C --> A[app Node.js :4000<br/>com SFU mediasoup]
  U <-- "voz e vídeo UDP/TCP 7882–7883" --> A
  A -- "Session pooler (TLS)" --> P[(Supabase PostgreSQL)]
  U -- "eventos e comunicados (só leitura) e criar sala (chave publicável)" --> P
  U -- "artes dos eventos" --> S[Supabase Storage]
```

- **Site na Vercel**, montado a partir do GitHub (`vercel.json`). O endereço do servidor das aulas entra no site na publicação (`VITE_SERVER_URL`).
- **Servidor das aulas na Oracle**, com domínio próprio e HTTPS gratuito e automático (Let's Encrypt via Caddy). Só o site cadastrado (`SITE_URL`) pode chamar a API. Quem abre o endereço do servidor no navegador vai para o site.
- **Banco na Supabase**, pela conexão *Session pooler* (a conexão direta da Supabase é só IPv6 e não funciona a partir da Oracle). As tabelas são criadas e atualizadas pelo próprio servidor ao iniciar (`prisma migrate deploy`).
- **Portas abertas na Oracle:** 80 e 443 (TCP) e 7882–7883 (UDP e TCP, voz e vídeo). Todo o resto fica fechado; o app só escuta em `127.0.0.1`.
- **Instalação em um comando:** `deploy/install.sh`. Passo a passo: [06 · Supabase](06-banco-na-supabase.md), [07 · Vercel](07-site-na-vercel.md) e [08 · Oracle](08-servidor-na-oracle.md).
- **Resiliência:** queda de conexão tem 60 s de carência. O participante mantém mão levantada, permissões e papel de anfitrião ao reconectar. Os serviços reiniciam sozinhos se o servidor reiniciar.
- **Redes que bloqueiam tudo, exceto a 443:** a mídia não conecta nelas (quadro e mãos seguem funcionando). A saída seria um TURN próprio na 443 com um subdomínio, ainda sem serviço externo. Fica como melhoria futura.
- **Se crescer:** várias turmas simultâneas e cheias pedem mais de um servidor. O caminho é o mesmo código com Redis (adapter do Socket.IO) e afinidade por código de sala no balanceador, cada servidor com seu SFU. Isso já não seria gratuito.

## Segurança e privacidade (LGPD)
- **Identidade:** em produção, SSO Novera (OIDC). Em desenvolvimento, convidado com nome. O **id público** do participante é um HMAC do id do cliente, então conhecer o id de alguém não permite se passar por ele.
- **Chave de anfitrião:** aleatória (192 bits), guardada só como hash SHA-256 e de uso único.
- **Tokens:** sessão JWT HS256 com expiração de 12 h. A mídia não tem token próprio: só quem tem a conexão autenticada da sala consegue abrir conexões de voz e vídeo, e cada pedido passa pelas regras de moderação.
- **Segredos de produção** (chave de sessão, gerada na instalação, e a connection string da Supabase) ficam em `deploy/.env` com permissão restrita e nunca entram no código nem no GitHub.
- **Tabelas da Supabase com RLS ligado:** fechadas para a API pública da Supabase. Só o servidor das aulas (dono das tabelas) e o painel leem e gravam.
- **Links externos** do feed aceitam apenas `http(s)`, abrem com `rel="noopener noreferrer"` e são validados no servidor.
- **Fontes self-hosted** (`@fontsource`), sem requisições a terceiros ao abrir a sala.
- **Nenhum dado de aluno é gravado:**
  - o banco guarda só salas e agenda (criadas pela professora) e os eventos da Novera;
  - nomes, presença, mãos, permissões e quadro ficam só na memória do servidor durante a aula;
  - não há gravação de vídeo, transcrição nem fotos;
  - os logs guardam só método e caminho dos pedidos, sem endereço IP nem cabeçalhos, e o Caddy não grava registro de acessos;
  - o nome digitado na entrada fica só na aba aberta do próprio aluno (`sessionStorage`) e some ao fechá-la.

## Onde está cada coisa no código

| Bloco | Caminho |
|---|---|
| Protocolo, permissões, schemas | `packages/shared/src/` |
| Domínio da sala (regras) | `apps/server/src/live/` |
| Realtime (Socket.IO) | `apps/server/src/realtime/` |
| Voz e vídeo (SFU mediasoup e cliente) | `apps/server/src/media/` · `apps/web/src/features/media/` |
| Feed Novera (tabela da Supabase, API, arquivo, demonstração) | `apps/server/src/feed/` |
| Sala de aula (layout, grade, dock) | `apps/web/src/features/classroom/` |
| Quadro | `apps/web/src/features/whiteboard/` |
| Moderação (painéis) | `apps/web/src/features/moderation/` |
| Bordas e aba de eventos Novera | `apps/web/src/features/novera-feed/` |
| Banco (Supabase): modelo, migrações e conexão | `apps/server/prisma/` · `apps/server/src/database.ts` |
| Site na Vercel | `vercel.json` · `apps/web/src/lib/server-url.ts` |
| Instalação do servidor das aulas | `Dockerfile` · `deploy/` |
