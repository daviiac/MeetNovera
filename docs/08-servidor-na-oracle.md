# 08 · Servidor das aulas na Oracle

Este guia instala o **servidor das aulas** na **Oracle Cloud Always Free**, a camada **sempre gratuita** da Oracle: sem mensalidade e sem cobrança por minuto.

O servidor cuida só do que precisa acontecer ao vivo:
- **voz e vídeo** para turmas de até **50 alunos**, sem LiveKit e sem nenhum serviço externo;
- o canal ao vivo do **quadro**, das **mãos levantadas** e da **moderação**.

O site fica na Vercel ([guia 07](07-site-na-vercel.md)) e o banco, com salas, agenda, eventos e comunicados, na Supabase ([guia 06](06-banco-na-supabase.md)).

> **Nenhum dado de aluno é gravado.** Nomes e presença ficam só na memória do servidor enquanto a aula acontece. O servidor não grava áudio, vídeo, fotos, nem o endereço IP de quem acessa.

**Ordem dos guias:** [06 · Supabase](06-banco-na-supabase.md) → [07 · Vercel](07-site-na-vercel.md) → este.

**Tempo estimado:** cerca de 1 hora, a maior parte esperando a Oracle e o DNS.

> **Quem executa:** alguém que consiga copiar e colar comandos num terminal. Não é preciso programar.

---

## O que você precisa antes

| Item | Para quê |
|---|---|
| Conta na **Oracle Cloud** | A máquina gratuita. A Oracle pede cartão só para verificar a identidade (veja *Cuidados* no fim). |
| Um **endereço** para o servidor | Um domínio próprio (por exemplo `aulas.seudominio.com.br`) ou um nome grátis do DuckDNS (por exemplo `novera-aulas.duckdns.org`). É o mesmo endereço de `VITE_SERVER_URL` na Vercel ([guia 07](07-site-na-vercel.md#ainda-não-tem-esse-endereço)). |
| A **connection string** da Supabase | Do [guia 06](06-banco-na-supabase.md), passo 3. |
| O **endereço do site** na Vercel | Do [guia 07](07-site-na-vercel.md), passo 3. |
| Um computador com terminal | No Windows, o **PowerShell** já tem o comando `ssh`. |

---

## Passo 1 · Criar a conta e escolher a região

1. Crie a conta em [oracle.com/br/cloud/free](https://www.oracle.com/br/cloud/free/).
2. Na **região inicial** (*home region*), escolha **Brazil East (São Paulo)** ou **Brazil Southeast (Vinhedo)**.
   - A região inicial **não pode ser trocada depois**.
   - Os recursos gratuitos só existem nela.
   - Uma região no Brasil deixa o vídeo com menos atraso para os alunos.

## Passo 2 · Criar a máquina

No painel: **Compute → Instances → Create instance**.

| Campo | Valor |
|---|---|
| Name | `novera-aulas` |
| Image | **Canonical Ubuntu 24.04** |
| Shape | **Ampere → VM.Standard.A1.Flex**, com **2 OCPUs** e **12 GB** de memória. É o máximo gratuito; o painel mostra o selo *Always Free-eligible*. |
| Networking | Crie uma rede nova (VCN) com **sub-rede pública** e marque **Assign a public IPv4 address**. |
| Add SSH keys | **Generate a key pair for me** e **baixe a chave privada**. Guarde esse arquivo: sem ele não há como entrar no servidor. |
| Boot volume | Mantenha o padrão (cerca de 50 GB; o gratuito vai até 200 GB). |

Clique em **Create** e anote o **endereço IP público** da máquina.

> **"Out of capacity"?** A máquina ARM gratuita às vezes está esgotada na região. Tente de novo em outro horário (cedo de manhã costuma funcionar). Não é erro seu.

## Passo 3 · Abrir as portas na rede da Oracle

Na página da máquina, abra **Subnet → Security List (Default) → Add Ingress Rules**. Adicione quatro regras, todas com **Source CIDR** `0.0.0.0/0`:

| Protocolo | Porta de destino | Uso |
|---|---|---|
| TCP | 80 | Emissão do certificado HTTPS |
| TCP | 443 | API e canal ao vivo (inclui a sinalização da voz e do vídeo) |
| UDP | 7882-7883 | Voz e vídeo |
| TCP | 7882-7883 | Voz e vídeo em redes que bloqueiam UDP |

O script de instalação abre essas mesmas portas no firewall interno da máquina.

## Passo 4 · Apontar o domínio

No painel de DNS do seu domínio, crie um registro:

| Tipo | Nome | Valor |
|---|---|---|
| A | `aulas` | o IP público do passo 2 |

- **Registro.br:** em **Domínios**, abra o domínio, clique em **Editar zona → Nova entrada** e preencha como na tabela.
- **DuckDNS:** não há registro para criar. Na página do DuckDNS, cole o IP no campo **current ip** do seu nome e clique em **update ip**.

A propagação leva de minutos a algumas horas. Para conferir, no PowerShell:

```powershell
nslookup aulas.seudominio.com.br
```

Quando aparecer o IP da máquina, siga em frente.

> **Importante:** o registro precisa apontar **direto** para o IP da máquina. Se o DNS for da Cloudflare, deixe a nuvem cinza (*DNS only*): a voz e o vídeo usam o IP do domínio para conectar.

## Passo 5 · Levar o projeto para o servidor

**Opção A, recomendada: pelo GitHub.** Facilita as atualizações.

Entre no servidor:

```powershell
ssh -i C:\caminho\da\chave.key ubuntu@IP_DA_MAQUINA
```

E, já dentro do servidor:

```bash
git clone https://github.com/daviiac/MeetNovera.git novera-aulas
```

Se o repositório for privado, o GitHub pede o seu usuário e, no lugar da senha, um *token* de acesso (GitHub → Settings → Developer settings → Personal access tokens).

**Opção B: copiar do computador.** No PowerShell do computador, empacote sem as pastas pesadas:

```powershell
tar --exclude=node_modules --exclude=dist -czf novera-aulas.tgz -C D:\Claude MeetNovera
```

Envie o pacote:

```powershell
scp -i C:\caminho\da\chave.key novera-aulas.tgz ubuntu@IP_DA_MAQUINA:~
```

E, dentro do servidor, extraia:

```bash
mkdir novera-aulas && tar -xzf novera-aulas.tgz -C novera-aulas --strip-components=1
```

## Passo 6 · Instalar

Dentro do servidor:

```bash
cd novera-aulas
sudo bash deploy/install.sh aulas.seudominio.com.br
```

O script:
1. Instala o Docker.
2. Abre as portas no firewall interno.
3. Pede duas coisas, só na primeira vez:
   - a **connection string** da Supabase (ao colar, ela não aparece na tela; é normal);
   - o **endereço do site** na Vercel.
4. Gera uma chave secreta e guarda tudo em `deploy/.env`.
5. Constrói e inicia o servidor. Na primeira vez, ele cria as tabelas na Supabase e cadastra os três eventos da Novera.

Na primeira vez, leva por volta de 10 minutos.

## Passo 7 · Conferir

1. **Saúde do servidor:** `https://aulas.seudominio.com.br/api/health` deve mostrar `{"ok":true,"media":"sfu"}`. Se mostrar `"preview"`, a voz e o vídeo não ligaram: veja o motivo nos logs (abaixo); quase sempre é o domínio ainda sem IP. O cadeado do HTTPS aparece em até 1 minuto no primeiro acesso.
2. **Endereço do servidor no navegador:** abrir `https://aulas.seudominio.com.br` leva para o site na Vercel.
3. **Site ligado ao servidor:** se ainda não fez, crie `VITE_SERVER_URL` na Vercel com o endereço do servidor e clique em **Redeploy** ([guia 07](07-site-na-vercel.md), passo 4).
4. **Aula de teste com duas pessoas, em redes diferentes**, pelo site da Vercel. Por exemplo, um computador no Wi-Fi e um celular no 4G:
   - crie uma sala e entre pelo link nos dois aparelhos;
   - ligue microfone e câmera;
   - confira se um ouve e vê o outro;
   - teste o quadro e a mão levantada.
4. **Antes da primeira turma cheia**, faça um ensaio com mais pessoas (veja *Capacidade* abaixo).

---

## Dia a dia

Todos os comandos abaixo rodam dentro do servidor, na pasta `~/novera-aulas`.

### Eventos e comunicados das bordas

Ficam numa tabela da Supabase, editada no painel, sem entrar no servidor: veja o [guia 06](06-banco-na-supabase.md#editar-eventos-e-comunicados).

### Atualizar a plataforma

```bash
git pull
sudo docker compose -f deploy/docker-compose.yml up -d --build
```

O site na Vercel se atualiza sozinho a cada envio ao GitHub. As tabelas da Supabase, quando mudam, são atualizadas pelo próprio servidor ao reiniciar.

### Trocar o endereço do site

Se o endereço do site mudar, ou se você acrescentar um domínio próprio na Vercel, edite o arquivo de configuração:

```bash
nano deploy/.env
```

- **Endereço principal:** mude a linha `SITE_URL='https://...'`.
- **Endereços extras:** acrescente `CORS_ORIGIN_EXTRA=https://meet.seudominio.com.br` (vários? separe por vírgula).

Salve (**Ctrl+O**, **Enter**, **Ctrl+X**) e aplique:

```bash
sudo docker compose -f deploy/docker-compose.yml up -d
```

### Ver o que está acontecendo (logs)

```bash
sudo docker compose -f deploy/docker-compose.yml logs -f --tail=100 app caddy
```

Os logs mostram erros e os caminhos acessados, sem nomes de alunos e sem endereços IP.

### Cópia de segurança

O servidor não guarda dados: as salas, a agenda e os eventos ficam na Supabase ([guia 06](06-banco-na-supabase.md#editar-eventos-e-comunicados)). Se a máquina se perder, basta criar outra e repetir este guia. Guarde só uma cópia do arquivo `deploy/.env` num lugar seguro.

---

## Capacidade e limites do plano gratuito

| Recurso | Plano gratuito | Uso esperado |
|---|---|---|
| Processador e memória | 2 núcleos ARM, 12 GB | Uma turma de 50 alunos com a voz de todos, a câmera do professor e algumas câmeras de alunos (**estimativa**, a confirmar no ensaio) |
| Tráfego de saída | 10 TB por mês | Cerca de 30 GB por hora de aula com 50 alunos, ou seja, **mais de 300 horas de aula por mês** |
| Disco | 200 GB | Só o sistema e o programa: nenhum dado de aula fica guardado aqui |

**Dicas para turmas cheias:**
- Use **Bloquear câmeras** quando as câmeras dos alunos não forem necessárias. Isso alivia o servidor e a internet dos alunos.
- Várias turmas ao mesmo tempo dividem os mesmos 2 núcleos. Faça o ensaio com o cenário real de vocês.

### Cuidados

- **Para nunca ser cobrado:** não clique em **Upgrade to Pay As You Go** (ou "Atualizar conta"). Sem essa atualização, a Oracle não cobra o cartão; ela só desliga o que passar do plano gratuito. Ao criar a conta, confira que é a oferta comum **Free Tier**: algumas ofertas especiais de teste não continuam gratuitas depois dos 30 dias. Crie a máquina sempre com o selo *Always Free-eligible* (2 núcleos e 12 GB, como no passo 2).
- **Máquina ociosa:** a Oracle pode recolher máquinas gratuitas que passem **7 dias** com processador, rede e memória **abaixo de 20%**. Com aulas toda semana o risco é baixo. Fique atento aos e-mails da Oracle. Se acontecer, nada se perde: os dados ficam na Supabase, e basta reinstalar o servidor.
- **Regras que mudam:** em junho de 2026 a Oracle reduziu o plano gratuito de 4 para 2 núcleos sem aviso prévio. Se acontecer de novo, a plataforma pode ir para outro servidor com os mesmos passos deste guia.
- **Redes muito restritas:** algumas redes corporativas bloqueiam tudo, exceto a porta 443. Nelas, quadro e mãos levantadas funcionam, mas áudio e vídeo podem não conectar. A solução, se for necessária, é ativar um servidor TURN próprio na porta 443, com um subdomínio. Fica como melhoria futura.
