# 07 · Site na Vercel

Este guia publica as **páginas do site** na Vercel, a partir do repositório no GitHub. As aulas continuam passando pelo **servidor da Oracle** ([guia 06](06-implantacao-oracle.md)): é ele que cria as salas, mantém o quadro e as mãos levantadas e transmite a voz e o vídeo. A Vercel só entrega as páginas.

| Parte | Onde fica | Endereço de exemplo |
|---|---|---|
| Site (as páginas) | Vercel | `https://meetnovera.vercel.app` |
| Servidor das aulas | Oracle | `https://aulas.seudominio.com.br` |

> **Antes de começar:** o servidor da Oracle precisa estar instalado e respondendo em `https://aulas.seudominio.com.br/api/health`. Sem ele, o site abre, mas não cria salas.

> **Custo:** o plano gratuito da Vercel (Hobby) é, pelas regras da própria Vercel, para uso **pessoal e não comercial**. Para uso da escola, a Vercel pede o plano **Pro**, que é pago por usuário (veja o valor atual em vercel.com/pricing). A instalação na Oracle já entrega o site de graça no endereço do servidor, então a Vercel é opcional.

---

## Passo 1 · Importar o projeto

1. Na Vercel, clique em **Add New → Project**.
2. Escolha o repositório **MeetNovera** do GitHub e clique em **Import**.
3. Na tela de configuração:
   - **Root Directory:** deixe como está (`./`).
   - **Framework Preset:** *Other*.
   - **Build, Output e Install:** não mexa. O arquivo `vercel.json` do projeto já diz como compilar.

## Passo 2 · Dizer onde está o servidor

Ainda na tela de configuração, abra **Environment Variables** e crie:

| Name | Value |
|---|---|
| `VITE_SERVER_URL` | `https://aulas.seudominio.com.br` |

Use o endereço do **servidor da Oracle**, começando com `https://` e sem nada depois do domínio. Sem essa variável, a publicação para com uma mensagem explicando o que falta.

Clique em **Deploy**. Em cerca de 1 minuto, a Vercel mostra o endereço do site, por exemplo `https://meetnovera.vercel.app`.

## Passo 3 · Liberar o site no servidor

O servidor só aceita pedidos de sites que ele conhece. No servidor da Oracle, na pasta `~/novera-aulas`:

```bash
nano deploy/.env
```

Acrescente uma linha com o endereço que a Vercel mostrou:

```
CORS_ORIGIN=https://meetnovera.vercel.app
```

Se o site tiver mais de um endereço (por exemplo, um domínio próprio na Vercel), separe por vírgula:

```
CORS_ORIGIN=https://meetnovera.vercel.app,https://meet.seudominio.com.br
```

Salve (**Ctrl+O**, **Enter**, **Ctrl+X**) e aplique:

```bash
sudo docker compose -f deploy/docker-compose.yml up -d
```

## Passo 4 · Conferir

1. Abra o endereço da Vercel. As bordas de **Eventos** e **Comunicados** devem aparecer na sala.
2. Crie uma sala, entre como professora e abra o link do convite num celular. Os links de convite usam o endereço da Vercel.
3. Ligue microfone e câmera nos dois aparelhos e confira se um vê e ouve o outro.

---

## Dia a dia

- **Atualizar o site:** cada envio para o ramo `main` do GitHub publica o site de novo, sozinho.
- **Atualizar o servidor:** continua manual, como no [guia 06](06-implantacao-oracle.md#atualizar-a-plataforma).
- **Trocar o endereço do servidor:** mude `VITE_SERVER_URL` em **Settings → Environment Variables** e publique de novo em **Deployments → ⋯ → Redeploy**. O endereço entra no site na hora da publicação.
- **O endereço do servidor continua abrindo o site.** Os dois endereços funcionam ao mesmo tempo.

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| A publicação falha com "Falta a variável VITE_SERVER_URL" | Faça o passo 2 e clique em **Redeploy** |
| A publicação falha com "precisa começar com https://" | Corrija o valor de `VITE_SERVER_URL` (passo 2) |
| O site abre, mas criar sala mostra "Sem conexão com o servidor" | Confira o passo 3 (o endereço em `CORS_ORIGIN` precisa ser igual ao da barra do navegador) e se `https://aulas.seudominio.com.br/api/health` responde |
| As bordas de eventos ficam vazias | Mesma causa da linha de cima |
| Uma prévia da Vercel (endereço com `-git-` no nome) não cria salas | Normal: só os endereços em `CORS_ORIGIN` são liberados. Use o endereço principal |
