# Novera Aulas

Plataforma de aulas ao vivo do ecossistema **Novera Academy**: os alunos assistem e interagem na aula, e a professora compartilha o material em tempo real. Tem identidade própria e reúne:
- sala de aula com voz e vídeo;
- quadro interativo em tempo real;
- fila de mãos levantadas;
- moderação do professor;
- bordas com os eventos e comunicados da Novera.

Turmas de até **50 alunos simultâneos**. **Nenhum dado de aluno é gravado**, em lugar nenhum, e não há fotos: nomes, presença, mãos e quadro existem só durante a aula.

Onde fica cada parte:
- **site:** Vercel, publicado a partir do GitHub;
- **salas, agenda, eventos e comunicados:** Supabase;
- **voz, vídeo e canal ao vivo:** servidor gratuito da Oracle Cloud (Always Free), com servidor de mídia próprio (mediasoup), sem assinatura e sem API externa de mídia.

## Documentação

| Documento | Conteúdo |
|---|---|
| [01 · Arquitetura](docs/01-arquitetura.md) | Escolhas técnicas e justificativas: mídia auto-hospedada para 50 alunos, sincronização do quadro, hospedagem e privacidade (LGPD) |
| [02 · Telas e fluxos](docs/02-telas-e-fluxos.md) | Mapa de telas, layout da sala, o que cada papel vê, fluxos do professor e do aluno |
| [03 · Modelo de dados](docs/03-modelo-de-dados.md) | O que é gravado (salas, agenda, eventos) e o que vive só em memória (tudo dos alunos) |
| [04 · Identidade visual](docs/04-identidade-visual.md) | Paleta extraída do logotipo, contraste, tipografia, uso da marca |
| [05 · Suposições e pendências](docs/05-suposicoes-e-pendencias.md) | Decisões do cliente, o que ainda precisa de confirmação e o estado de cada funcionalidade |
| [06 · Banco e eventos na Supabase](docs/06-banco-na-supabase.md) | Criar o projeto, a pasta das artes e a conexão; editar eventos e comunicados no painel |
| [07 · Site na Vercel](docs/07-site-na-vercel.md) | Publicar as páginas do site a partir do GitHub |
| [08 · Servidor das aulas na Oracle](docs/08-servidor-na-oracle.md) | Instalar o servidor gratuito de voz, vídeo e canal ao vivo; atualizar e ver logs |

## Colocar no ar

Siga os guias nesta ordem:
1. [Supabase](docs/06-banco-na-supabase.md): crie o projeto e o bucket `eventos` com as artes, crie as tabelas com `npm run supabase:tabelas` e ligue o site com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. [Vercel](docs/07-site-na-vercel.md): importe o repositório e publique. Quando tiver o endereço do servidor das aulas, defina `VITE_SERVER_URL` e clique em **Redeploy**.
3. [Oracle](docs/08-servidor-na-oracle.md): crie a máquina gratuita, aponte um subdomínio para ela e, dentro do servidor, rode:

```bash
sudo bash deploy/install.sh aulas.seudominio.com.br
```

O script pede a connection string da Supabase e o endereço do site na Vercel.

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

Sobe um PostgreSQL local, no lugar da Supabase. Depois:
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
  src/feed/          Eventos e comunicados Novera (tabela da Supabase, API, arquivo JSON ou demonstração)
  prisma/            Modelo de dados e migrações
apps/web/            React + Vite
  src/pages/         Início, antessala, saída
  src/features/      classroom · whiteboard · moderation · novera-feed · media
  src/styles/        Tokens da marca (paleta, tipografia, forma)
deploy/              Servidor das aulas: Docker Compose, Caddy (HTTPS), script e artes de exemplo dos eventos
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
| — | Hospedagem: Supabase (dados), Vercel (site) e Oracle (voz e vídeo) | 🟡 Pacote e guias prontos; site e servidor em endereços diferentes testados no computador; falta executar com os serviços reais |
| 7–9, 14 | Grupos e breakouts, chat e atividades, enquetes e perguntas, fundos temáticos | 📐 Arquitetura definida; a reconfirmar com o cliente (escopo de 09/12/2026) |
| 11 | Transcrição | ⛔ Fora do escopo (gravaria a fala dos alunos) |
| 10 | Gravação de vídeo | ⛔ Fora do escopo (decisão do cliente) |

Os detalhes e as decisões que dependem do cliente estão em [05 · Suposições e pendências](docs/05-suposicoes-e-pendencias.md).
