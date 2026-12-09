# 07 · Site na Vercel

A Vercel publica as **páginas do site** a partir do repositório no GitHub. Cada parte da plataforma fica num lugar:

| Parte | Onde fica | Endereço de exemplo |
|---|---|---|
| Site (as páginas) | Vercel | `https://meet-novera.vercel.app` |
| Salas, agenda, eventos e comunicados | Supabase ([guia 06](06-banco-na-supabase.md)) | painel da Supabase |
| Servidor das aulas: voz, vídeo, quadro, mãos levantadas e moderação | Oracle ([guia 08](08-servidor-na-oracle.md)) | `https://aulas.seudominio.com.br` |

> **Custo:** o plano gratuito da Vercel (Hobby) é, pelas regras da própria Vercel, para uso **pessoal e não comercial**. Para uso da escola, a Vercel pede o plano **Pro**, que é pago por usuário (veja o valor atual em vercel.com/pricing).

---

## Passo 1 · Importar o projeto

1. Na Vercel, clique em **Add New → Project**.
2. Escolha o repositório **MeetNovera** do GitHub e clique em **Import**.
3. Na tela de configuração:
   - **Root Directory:** deixe como está (`./`).
   - **Application Preset:** *Other*.
   - **Build and Output Settings:** não mexa. O arquivo `vercel.json` do projeto já diz como montar o site.

## Passo 2 · Publicar

Clique em **Deploy**. Em cerca de 1 minuto, o site está no ar.

Crie também as variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ([guia 06](06-banco-na-supabase.md), passo 5). Com elas, o site cria e agenda salas e mostra os eventos direto da Supabase.

Enquanto o servidor das aulas não estiver ligado (passo 4), criar e abrir uma sala funciona, mas o botão **Entrar na aula** avisa que o servidor das aulas não está no ar. Voz, vídeo e quadro dependem dele.

## Passo 3 · Anotar o endereço do site

Abra **Domains** no projeto da Vercel e anote o endereço principal, o que **não** tem `-git-` nem letras sorteadas no nome (por exemplo `https://meet-novera.vercel.app`).

O script de instalação do servidor das aulas ([guia 08](08-servidor-na-oracle.md), passo 6) vai pedir esse endereço. Só o site nesse endereço pode usar o servidor.

## Passo 4 · Ligar o site ao servidor das aulas

Faça este passo quando tiver o endereço do servidor das aulas ([guia 08](08-servidor-na-oracle.md), passo 4). Não é preciso esperar o servidor ficar pronto: basta saber o nome do endereço.

1. No projeto da Vercel, abra **Settings → Environment Variables** e crie:

   | Key | Value |
   |---|---|
   | `VITE_SERVER_URL` | `https://aulas.seudominio.com.br` |

   O valor começa com `https://` e não tem nada depois do domínio.
2. Clique em **Save**.
3. Em **Deployments**, abra a publicação mais recente e clique em **⋯ → Redeploy**. O endereço entra no site na hora da publicação.

### Ainda não tem esse endereço?

Você não precisa do servidor pronto, só do **nome** do endereço. Escolha um dos dois:

| Opção | Custo | Como fica o endereço |
|---|---|---|
| **Domínio próprio** (recomendado para a escola): registre, por exemplo, `noveraacademy.com.br` no registro.br | taxa anual pequena (confira no registro.br) | `https://aulas.noveraacademy.com.br` |
| **DuckDNS** (grátis): entre em duckdns.org com a sua conta Google ou GitHub, digite um nome e clique em **add domain** | grátis | `https://novera-aulas.duckdns.org` |

O IP da máquina entra depois, no [guia 08](08-servidor-na-oracle.md), passo 4.

## Passo 5 · Conferir (depois do servidor no ar)

1. Abra o endereço do site. As bordas de **Eventos** e **Comunicados** devem aparecer na sala.
2. Crie uma sala, entre como professora e abra o link do convite num celular. Os links de convite usam o endereço da Vercel.
3. Ligue microfone e câmera nos dois aparelhos e confira se um vê e ouve o outro.

---

## Dia a dia

- **Atualizar o site:** cada envio para o ramo `main` do GitHub publica o site de novo, sozinho.
- **Trocar o endereço do servidor:** mude `VITE_SERVER_URL` em **Settings → Environment Variables** e publique de novo em **Deployments → ⋯ → Redeploy**. O endereço entra no site na hora da publicação.
- **Usar um domínio próprio no site** (por exemplo `meet.seudominio.com.br`): configure em **Domains** na Vercel. Depois, no servidor das aulas, acrescente o novo endereço em `CORS_ORIGIN_EXTRA` ([guia 08](08-servidor-na-oracle.md#trocar-o-endereço-do-site)).

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| Criar sala mostra "O servidor das aulas ainda não está no ar" | Faltam as variáveis da Supabase ([guia 06](06-banco-na-supabase.md), passo 5). Crie e clique em **Redeploy** |
| Criar sala mostra "O banco das salas ainda não está pronto" | Faltam as tabelas na Supabase: rode `npm run supabase:tabelas` ([guia 06](06-banco-na-supabase.md), passo 4) |
| **Entrar na aula** avisa que o servidor das aulas não está no ar | Falta o passo 4, ou o valor de `VITE_SERVER_URL` é o endereço do próprio site. Corrija e clique em **Redeploy** |
| A publicação falha com "precisa começar com https://" | Corrija o valor de `VITE_SERVER_URL` (passo 4) |
| O site abre, mas criar sala mostra "Sem conexão com o servidor" | Confira se `https://aulas.seudominio.com.br/api/health` responde e se o endereço na barra do navegador é o mesmo informado na instalação do servidor (`SITE_URL`) |
| As bordas de eventos ficam vazias | Confira as variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e se as tabelas já foram criadas ([guia 06](06-banco-na-supabase.md), passos 4 e 5), ou se há item ativo na tabela |
| A publicação falha com "é a chave secreta" | Troque `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` pela chave publicável (`sb_publishable_...`) e clique em **Redeploy** |
| Uma prévia da Vercel (endereço com `-git-` no nome) não cria salas | Normal: só o endereço principal é liberado no servidor. Use o endereço principal |
