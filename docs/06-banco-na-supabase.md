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
4. Troque `[YOUR-PASSWORD]` pela senha do passo 1.

Guarde esse texto: o script de instalação do servidor ([guia 08](08-servidor-na-oracle.md), passo 6) vai pedir. **Não mande para ninguém e não coloque no GitHub:** quem tiver esse texto entra no banco.

## Passo 4 · As tabelas

Não é preciso criar nada. Na primeira vez que o servidor das aulas liga, ele cria as tabelas e já cadastra os três eventos da Novera.

Em **Table Editor** aparecem:

| Tabela | O que guarda |
|---|---|
| `eventos_e_comunicados` | Eventos e comunicados das bordas. **É a única que a equipe edita.** |
| `Room` e `Schedule` | Salas e aulas agendadas pelas professoras (código, título e horário) |
| `_prisma_migrations` | Controle interno das versões do banco |

O painel mostra um aviso de **RLS** ligado nessas tabelas. É de propósito: fecha as tabelas para a API pública da Supabase, e só o servidor das aulas e o painel conseguem ler e gravar.

---

## Editar eventos e comunicados

Abra **Table Editor → eventos_e_comunicados**.
- Para criar um item, use **Insert → Insert row**.
- Para mudar um item, clique duas vezes na célula.

As mudanças aparecem nas salas em até 3 minutos, sem reiniciar nada.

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

**Se um item não aparecer:** quase sempre o link não começa com `https://`, ou a arte não é `.png`, `.jpg` ou `.webp`. O item com erro fica de fora, os outros continuam no ar e o motivo aparece no log do servidor ([guia 08](08-servidor-na-oracle.md#ver-o-que-está-acontecendo-logs)).

**Horário:** o banco fica no horário de Brasília e as datas aparecem com `-03` no final. Se o painel mostrar `+00`, escreva o horário com `-03` no fim, por exemplo `2027-01-10 19:00-03`.

**Cópia de segurança:** de vez em quando, exporte a tabela em **Table Editor → eventos_e_comunicados → Export → Export table as CSV**.

---

## Plano gratuito

- **Espaço:** o banco guarda só textos curtos e as artes são poucas. O plano gratuito (500 MB de banco e 1 GB de arquivos) sobra.
- **Projeto pausado:** a Supabase pode pausar projetos gratuitos que ficam cerca de uma semana sem uso. Se acontecer, abra o projeto no painel e clique em **Restore**: os dados continuam lá.
- **Tráfego:** cada arte é baixada pelos alunos ao entrar na sala e conta no limite de tráfego do plano gratuito. Use imagens leves, de até cerca de 300 KB.
