# Novera Aulas

Plataforma de aulas ao vivo do ecossistema **Novera Academy**, para professores compartilharem material e atividades com os alunos em tempo real. Tem identidade própria e reúne:
- sala de aula com voz e vídeo;
- quadro interativo em tempo real;
- fila de mãos levantadas;
- moderação do professor;
- bordas com os eventos e comunicados da Novera.

Turmas de até **50 alunos simultâneos**. Roda **sem nenhuma assinatura e sem API externa**, em um servidor gratuito da Oracle Cloud (Always Free): a voz e o vídeo passam por um servidor de mídia próprio (mediasoup) dentro da plataforma.

## Documentação

| Documento | Conteúdo |
|---|---|
| [01 · Arquitetura](docs/01-arquitetura.md) | Escolhas técnicas e justificativas: mídia auto-hospedada para 50 alunos, sincronização do quadro, transcrição, implantação e LGPD |
| [02 · Telas e fluxos](docs/02-telas-e-fluxos.md) | Mapa de telas, layout da sala, o que cada papel vê, fluxos do professor e do aluno |
| [03 · Modelo de dados](docs/03-modelo-de-dados.md) | Salas, agendamentos, participantes, permissões, eventos Novera, transcrições |
| [04 · Identidade visual](docs/04-identidade-visual.md) | Paleta extraída do logotipo, contraste, tipografia, uso da marca |
| [05 · Suposições e pendências](docs/05-suposicoes-e-pendencias.md) | Decisões do cliente, o que ainda precisa de confirmação e o estado de cada funcionalidade |
| [06 · Instalação na Oracle](docs/06-implantacao-oracle.md) | Passo a passo para colocar no ar de graça, editar eventos, atualizar e fazer cópias de segurança |
| [07 · Site na Vercel](docs/07-site-na-vercel.md) | Publicar as páginas do site na Vercel, ligadas ao servidor das aulas na Oracle |

## Colocar no ar (servidor gratuito)

Siga o [guia de instalação na Oracle](docs/06-implantacao-oracle.md). Em resumo:
1. Crie a máquina gratuita.
2. Aponte um subdomínio para ela.
3. Dentro do servidor, rode:

```bash
sudo bash deploy/install.sh aulas.seudominio.com.br
```

Para publicar as páginas do site na Vercel (o servidor das aulas continua na Oracle), siga o [guia da Vercel](docs/07-site-na-vercel.md).

## Rodar no computador (desenvolvimento)

Requisitos: **Node.js 22 ou mais recente**.

```powershell
npm install
```

```powershell
npm run dev
```

- **App:** http://localhost:5173
- **API:** http://localhost:4000 (o Vite encaminha `/api` e `/socket.io` para ela)

Sem nenhuma configuração, o servidor roda assim:
- **Voz e vídeo ligados:** o servidor já traz o SFU próprio (mediasoup), escutando só neste computador (porta 7882). Duas abas trocam vídeo e som entre si.
- **Banco em memória:** as salas somem quando o servidor reinicia.
- **Feed de demonstração:** os eventos e comunicados são de exemplo.

Para testar como professor e aluno ao mesmo tempo:
1. Crie a sala em uma aba.
2. Abra o mesmo link em **outra aba**. Cada aba é um participante diferente, e só a primeira vira anfitriã.

### Com banco de dados (Docker)

```powershell
docker compose up -d
```

Sobe o PostgreSQL, como no servidor. Depois:
1. Copie `.env.example` para `apps/server/.env` e preencha `DATABASE_URL` (o valor está no topo de `docker-compose.yml`).
2. Rode a migração:

```powershell
npm run db:migrate -w @novera/server
```

### Verificações

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run build
```

## Estrutura

```
packages/shared/     Protocolo, permissões, schemas Zod e regras compartilhadas (cliente e servidor)
apps/server/         Fastify (HTTP) + Socket.IO (tempo real) + SFU mediasoup (voz e vídeo) + Prisma
  src/live/          Domínio da sala: quadro, mãos, moderação, presença
  src/realtime/      Canal Socket.IO, autenticação e limite de taxa
  src/media/         SFU próprio: salas de mídia, transmissões, silenciar, bloquear câmera
  src/feed/          Eventos e comunicados Novera (API, arquivo JSON ou demonstração)
  prisma/            Modelo de dados e migrações
apps/web/            React + Vite
  src/pages/         Início, antessala, saída
  src/features/      classroom · whiteboard · moderation · novera-feed · media
  src/styles/        Tokens da marca (paleta, tipografia, forma)
deploy/              Instalação no servidor: Docker Compose, Caddy (HTTPS), script e feed de exemplo
Dockerfile           Imagens do servidor (ARM e x86)
docs/                Documentação do projeto
tools/brand/         Geração dos arquivos do logotipo (claro, escuro, emblema, favicon)
```

## Estado das funcionalidades

| # | Funcionalidade | Estado |
|---|---|---|
| 1 | Quadro sincronizado em tempo real | ✅ Implementado |
| 2 | Alunos no quadro com liberação e revogação pelo professor | ✅ Implementado |
| 3 | Levantar a mão e fila de ajuda | ✅ Implementado |
| 4 | Criar sala na hora e agendar com data e horário; enviar o link por WhatsApp, e-mail ou copiar | ✅ Implementado |
| 5 | Transferir o papel de anfitrião | Fora do escopo: só quem cria a sala controla a aula |
| 6 | Silenciar todos, bloquear microfone e vídeo | ✅ Implementado, imposto também no servidor de mídia |
| — | Voz e vídeo entre todos da sala (SFU próprio, sem serviço externo) | ✅ Implementado e testado em duas abas; falta o teste em redes diferentes, na Oracle |
| — | Bordas de eventos e comunicados com links; aba "Novidades" com contagem regressiva | ✅ Implementado |
| 12 | Cancelamento de ruído | 🟡 Nível do navegador; reforço gratuito descrito na arquitetura |
| 13 | Até 50 alunos simultâneos | 🟡 Limite, grade paginada e simulcast prontos; falta ensaio com carga |
| — | Instalação gratuita na Oracle | 🟡 Pacote e guia prontos; ainda não executados num servidor real |
| — | Site na Vercel ligado ao servidor da Oracle | 🟡 Configuração e guia prontos, testados no computador; publicação feita pela equipe |
| 7–9, 11, 14 | Grupos e breakouts, chat e atividades, enquetes, perguntas e tarefas, transcrição, fundos temáticos | 📐 Arquitetura e modelo definidos; implementação nas próximas fases |
| 10 | Gravação de vídeo | ⛔ Fora do escopo (decisão do cliente) |

Os detalhes e as decisões que dependem do cliente estão em [05 · Suposições e pendências](docs/05-suposicoes-e-pendencias.md).
