# 06 · Banco e eventos na Supabase

A Supabase guarda só duas coisas:
- as **salas e a agenda** que as professoras criam;
- os **eventos e comunicados** das bordas, que a equipe edita direto no painel.

> **Nenhum dado de aluno é gravado.** Nomes, presença, mãos levantadas, o quadro, a voz e as câmeras nunca vão para o banco nem para arquivo. Eles existem só enquanto a aula acontece, na memória do servidor das aulas, e somem quando ela termina. Não há fotos de alunos em lugar nenhum.

**Ordem dos guias:** este (Supabase) → [07 · Site na Vercel](07-site-na-vercel.md) → [08 · Servidor das aulas na Oracle](08-servidor-na-oracle.md).

---

## Passo 1 · Criar o projeto

No painel da Supabase, clique em **New project**:

| Campo | Valor |
|---|---|
| Name | `novera-aulas` |
| Database Password | Clique em **Generate a password** e guarde a senha num lugar seguro. Use só letras e números. |
| Region | **South America (São Paulo)** |
| Plan | **Free** |

## Passo 2 · Criar a pasta das artes dos eventos

1. Abra **Storage → New bucket**.
2. Em **Name**, escreva `eventos`.
3. Marque **Public bucket** e salve.
4. Abra o bucket `eventos`, clique em **Upload files** e envie as três artes da pasta `deploy/feed-imagens-exemplo/` do projeto:
   - `desafio-21-dias.png`;
   - `reserva-antecipada-2027.png`;
   - `english-movie-night.png`.

> Esse bucket é só para as artes dos eventos. Nunca coloque fotos de alunos nele.

## Passo 3 · Copiar a connection string

É o "endereço com senha" que o servidor das aulas usa para falar com o banco.

1. No topo do projeto, clique em **Connect**.
2. Em **Connection String**, escolha **Session pooler**.
   - Não use a **Direct connection**: ela não funciona a partir da Oracle.
   - Não use a **Transaction pooler** (porta 6543).
3. Copie o texto. Ele começa com `postgresql://postgres.` e termina em `pooler.supabase.com:5432/postgres`.
4. Para o passo 4 pode deixar `[YOUR-PASSWORD]` como está: o comando pede a senha separado. Para o servidor das aulas ([guia 08](08-servidor-na-oracle.md)), troque `[YOUR-PASSWORD]` pela senha do passo 1.

Guarde esse texto: ele é pedido no passo 4 e no script de instalação do servidor ([guia 08](08-servidor-na-oracle.md), passo 6). **Não mande para ninguém e não coloque no GitHub:** quem tiver esse texto entra no banco.

## Passo 4 · Criar as tabelas

Dá para criar agora, sem esperar o servidor das aulas. Escolha um dos dois jeitos.

### Jeito mais fácil: SQL Editor (sem senha e sem terminal)

1. No VS Code (ou no Bloco de Notas), abra o arquivo `deploy/supabase-tabelas.sql` do projeto. Aperte **Ctrl+A** e depois **Ctrl+C**.
2. No painel da Supabase, abra **SQL Editor** no menu da esquerda e clique em **New query** (ou no **+**).
3. Cole com **Ctrl+V** e clique em **Run** (ou aperte **Ctrl+Enter**).
4. Se a Supabase perguntar sobre uma operação destrutiva ou sobre RLS, confirme: o arquivo só tira permissões da chave publicável e já liga o RLS em todas as tabelas.
5. Deve aparecer **Success. No rows returned**. Em **Table Editor** já aparecem as tabelas e os três eventos.

O arquivo roda tudo de uma vez: se der erro, nada fica pela metade. Se já tiver rodado antes, ele avisa e não muda nada. Ele também grava o histórico do Prisma, para o servidor das aulas não tentar criar tudo de novo quando ligar. Esse arquivo serve só para criar as tabelas pela primeira vez. As mudanças que vierem depois entram sozinhas quando o servidor das aulas liga, ou pelo terminal (abaixo).

### Pelo terminal

Na pasta do projeto, rode:

```powershell
npm run supabase:tabelas
```

1. Cole a connection string do passo 3 (botão direito do mouse ou Ctrl+V) e aperte Enter. Pode colar do jeito que o painel mostra, ainda com `[YOUR-PASSWORD]`.
2. Quando aparecer **Senha do banco:**, digite a senha do passo 1 e aperte Enter.

Nada do que você cola ou digita aparece na tela, e nada fica gravado em arquivo. Por isso, **não digite a senha direto no PowerShell** fora do comando: ela ficaria no histórico do terminal. O comando mostra o endereço com a senha escondida, cria as tabelas e já cadastra os três eventos da Novera. Pode rodar de novo quando quiser: o que já existe fica como está.

| O comando diz | O que fazer |
|---|---|
| "Nada chegou" | A colagem não funcionou. Cole com o botão direito do mouse e aperte Enter |
| "não é a connection string" | Você colou só a senha. Cole primeiro o endereço inteiro (começa com `postgresql://`); a senha é pedida depois |
| "conexão direta" ou "Transaction pooler" | Volte ao passo 3 e copie a do **Session pooler** |
| "As tabelas não foram criadas" ou "Can't reach database server" | Quase sempre é senha errada. Se esqueceu, crie outra em **Connect → Reset database password** (ou **Database → Settings → Database access → Password access**). Depois de 2 senhas erradas seguidas, a Supabase bloqueia o seu IP por uns 30 minutos: desbloqueie em **Database → Settings → Banned IPs → Unban IP** ou espere, e rode de novo |

Se preferir esperar, o servidor das aulas faz o mesmo sozinho na primeira vez que liga ([guia 08](08-servidor-na-oracle.md)).

Em **Table Editor** aparecem:

| Tabela | O que guarda | Quem lê |
|---|---|---|
| `eventos_e_comunicados` | Eventos e comunicados das bordas. **É a única que a equipe edita.** | O site (só as linhas ativas) e o servidor das aulas |
| `Room` e `Schedule` | Salas e aulas agendadas pelas professoras (código, título e horário) | O servidor das aulas. O site só cria e consulta salas pelas funções `criar_sala` e `ver_sala` |
| `_prisma_migrations` | Controle interno das versões do banco | Só o servidor das aulas |

O **RLS** fica ligado em todas. A chave publicável do site (passo 5) consegue só duas coisas:

- **ler** as linhas ativas de `eventos_e_comunicados`;
- **criar uma sala nova e ver os dados públicos de uma sala** (código, título e horário), pelas funções `criar_sala` e `ver_sala` (em **Database → Functions**). Ela não apaga nem muda salas e nunca vê a chave da professora. Para evitar abuso, no máximo 30 salas podem ser criadas por minuto.

Assim, criar e agendar salas funciona no site mesmo antes do servidor das aulas estar no ar. A aula ao vivo (voz, vídeo e quadro) começa quando o servidor estiver ligado.

## Passo 5 · Ligar o site à Supabase

O site busca os eventos e comunicados e cria as salas direto na Supabase, sem login. Ele usa duas informações:

1. Abra **Project Settings → API Keys**.
2. Copie a **Publishable key** (começa com `sb_publishable_`). **Nunca use a Secret key** (`sb_secret_`): ela dá acesso total ao banco. Se ela for colocada no site por engano, a publicação para com um aviso.
3. O endereço do projeto é `https://<id-do-projeto>.supabase.co` (aparece em **Connect** e em **Project Settings → Data API**).
4. Na Vercel, abra o projeto e vá em **Settings → Environment Variables**. Crie:

   | Key | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<id-do-projeto>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` |

5. Em **Deployments**, clique em **⋯ → Redeploy**.

Para testar no seu computador, as mesmas duas linhas ficam em `apps/web/.env` (veja `apps/web/.env.example`). Esse arquivo não vai para o GitHub.

---

## Editar eventos e comunicados

Abra **Table Editor → eventos_e_comunicados**.
- Para criar um item, use **Insert → Insert row**.
- Para mudar um item, clique duas vezes na célula.

As mudanças aparecem nas salas em até 2 minutos, sem reiniciar nada.

| Coluna | Obrigatória | O que colocar |
|---|---|---|
| `ativo` | já vem marcada | Desmarque para esconder o item sem apagar |
| `tipo` | sim | `evento` (borda esquerda, com contagem regressiva), `comunicado` (borda direita) ou `novidade` (aba Novidades) |
| `titulo` | sim | Até 120 caracteres |
| `resumo` | não | Descrição curta, até 280 caracteres |
| `link` | sim | O que abre ao clicar. Precisa começar com `https://` |
| `arte` | não | Nome do arquivo enviado ao bucket `eventos`, por exemplo `desafio-21-dias.png`. Aceita `.png`, `.jpg` e `.webp`; prefira imagens leves, com cerca de 600 px de largura |
| `inicio` / `fim` | não | Horário de Brasília, por exemplo `2027-01-10 19:00`. Com início, a borda mostra o dia e a aba faz a contagem regressiva. Sem fim, o evento dura 1 hora. Eventos encerrados somem sozinhos |
| `publicado_em` | já vem preenchida | A partir de quando o item aparece |
| `expira_em` | não | Quando o item deixa de aparecer |
| `prioridade` | já vem `0` | Número maior aparece primeiro |
| `id` | automático | Não mexa |

**Os três eventos já cadastrados** (Desafio dos 21 dias, Reserva antecipada 2027 e English Movie Night) estão com links provisórios (`novera.example`) e sem data. Troque pelos links e datas reais.

**Se um item não aparecer:** quase sempre o link não começa com `https://`, ou a arte não é `.png`, `.jpg` ou `.webp`. O item com erro fica de fora e os outros continuam no ar.

**Horário:** o banco fica no horário de Brasília e as datas aparecem com `-03` no final. Se o painel mostrar `+00`, escreva o horário com `-03` no fim, por exemplo `2027-01-10 19:00-03`.

**Cópia de segurança:** de vez em quando, exporte a tabela em **Table Editor → eventos_e_comunicados → Export → Export table as CSV**.

---

## Plano gratuito

- **Espaço:** o banco guarda só textos curtos e as artes são poucas. O plano gratuito (500 MB de banco e 1 GB de arquivos) sobra.
- **Projeto pausado:** a Supabase pode pausar projetos gratuitos que ficam cerca de uma semana sem uso. Se acontecer, abra o projeto no painel e clique em **Restore**: os dados continuam lá.
- **Registros da própria Supabase:** como todo serviço na internet, a Supabase guarda por pouco tempo um registro técnico dos acessos (endereço IP e navegador de quem abriu o site) para segurança e diagnóstico. O site não grava nada disso; no plano gratuito esse registro some em cerca de 1 dia.
- **Tráfego:** cada arte é baixada pelos alunos ao entrar na sala e conta no limite de tráfego do plano gratuito. Use imagens leves, de até cerca de 300 KB.
