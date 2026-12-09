# 06 · Instalação no servidor gratuito da Oracle

Este guia coloca a plataforma no ar na **Oracle Cloud Always Free**, a camada **sempre gratuita** da Oracle: sem mensalidade e sem cobrança por minuto. Ao final, as aulas ficam em um endereço como `https://aulas.seudominio.com.br`, com quadro, mãos levantadas, moderação, bordas de eventos e **voz e vídeo** para turmas de até **50 alunos**. A voz e o vídeo rodam dentro do próprio servidor, sem LiveKit e sem nenhum serviço externo.

**Tempo estimado:** cerca de 1 hora, a maior parte esperando a Oracle e o DNS.

> **Quem executa:** alguém que consiga copiar e colar comandos num terminal. Não é preciso programar.

---

## O que você precisa antes

| Item | Para quê |
|---|---|
| Conta na **Oracle Cloud** | A máquina gratuita. A Oracle pede cartão só para verificar a identidade. |
| Acesso ao **DNS** do seu domínio | Criar o endereço das aulas, por exemplo `aulas.seudominio.com.br`. |
| Esta pasta do projeto | O código que vai para o servidor. |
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
| TCP | 443 | App, API e sinalização da voz e do vídeo |
| UDP | 7882-7883 | Voz e vídeo |
| TCP | 7882-7883 | Voz e vídeo em redes que bloqueiam UDP |

O script de instalação abre essas mesmas portas no firewall interno da máquina.

## Passo 4 · Apontar o domínio

No painel de DNS do seu domínio, crie um registro:

| Tipo | Nome | Valor |
|---|---|---|
| A | `aulas` | o IP público do passo 2 |

A propagação leva de minutos a algumas horas. Para conferir, no PowerShell:

```powershell
nslookup aulas.seudominio.com.br
```

Quando aparecer o IP da máquina, siga em frente.

> **Importante:** o registro precisa apontar **direto** para o IP da máquina. Se o DNS for da Cloudflare, deixe a nuvem cinza (*DNS only*): a voz e o vídeo usam o IP do domínio para conectar.

## Passo 5 · Levar o projeto para o servidor

**Opção A, recomendada: repositório Git privado** (GitHub, GitLab etc.). Facilita as atualizações.

Entre no servidor:

```powershell
ssh -i C:\caminho\da\chave.key ubuntu@IP_DA_MAQUINA
```

E, já dentro do servidor:

```bash
git clone https://github.com/SUA_ORGANIZACAO/novera-aulas.git
```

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
3. Gera senhas e chaves aleatórias em `deploy/.env`.
4. Constrói e inicia tudo.

Na primeira vez, leva por volta de 10 minutos.

Ao terminar, abra `https://aulas.seudominio.com.br`. O cadeado do HTTPS aparece em até 1 minuto no primeiro acesso.

## Passo 7 · Conferir

1. **Saúde do servidor:** `https://aulas.seudominio.com.br/api/health` deve mostrar `{"ok":true,"media":"sfu"}`. Se mostrar `"preview"`, a voz e o vídeo não ligaram: veja o motivo nos logs (abaixo); quase sempre é o domínio ainda sem IP.
2. **Aula de teste com duas pessoas, em redes diferentes**, por exemplo um computador no Wi-Fi e um celular no 4G:
   - crie uma sala e entre pelo link nos dois aparelhos;
   - ligue microfone e câmera;
   - confira se um ouve e vê o outro;
   - teste o quadro e a mão levantada.
3. **Antes da primeira turma cheia**, faça um ensaio com mais pessoas (veja *Capacidade* abaixo).

> **Site na Vercel (opcional):** este servidor já entrega o site. Se preferir publicar as páginas na Vercel, siga o [guia 07](07-site-na-vercel.md) depois deste passo.

---

## Dia a dia

Todos os comandos abaixo rodam dentro do servidor, na pasta `~/novera-aulas`.

### Eventos e comunicados das bordas
Edite o arquivo `deploy/feed/novera-feed.json`:

```bash
nano deploy/feed/novera-feed.json
```

Para trocar a arte de um evento, copie a imagem para a pasta `deploy/feed/` do servidor e coloque o nome do arquivo no campo `image`. A instalação já deixa ali as artes do Desafio dos 21 dias, da Reserva antecipada 2027 e da English Movie Night. Prefira imagens com cerca de 600 px de largura.

A mudança aparece nas salas em até 2 minutos, sem reiniciar nada. Se o arquivo ficar com erro de formato, a plataforma mantém a última versão válida e registra o problema no log.

| Campo | Obrigatório | Significado |
|---|---|---|
| `id` | sim | Identificador único, sem espaços (`aulao-redacao-jan`) |
| `kind` | sim | `event` (borda esquerda e contagem regressiva), `announcement` (borda direita) ou `news` (aba Novidades) |
| `title` | sim | Título, com até 120 caracteres |
| `summary` | não | Descrição curta, com até 280 caracteres |
| `url` | sim | Link aberto ao clicar (precisa começar com `https://`) |
| `image` | não | Arte do evento: só o **nome** de um arquivo `.png`, `.jpg` ou `.webp` guardado na mesma pasta `deploy/feed/` (por exemplo `desafio-21-dias.png`). Aparece em miniatura na borda e inteira no cartão que abre ao passar o mouse |
| `publishedAt` | sim | A partir de quando aparece, por exemplo `2027-01-10T09:00:00-03:00` |
| `startsAt` / `endsAt` | não | Início e fim do evento. Com data, a borda mostra o dia e a aba faz a contagem regressiva; sem `endsAt`, o evento dura 1 hora. Eventos encerrados somem sozinhos. Sem data, o evento fica na borda até `expiresAt` |
| `expiresAt` | não | Quando o item deixa de aparecer |
| `priority` | não | Número maior aparece primeiro |

### Atualizar a plataforma

```bash
git pull
sudo docker compose -f deploy/docker-compose.yml up -d --build
```

### Ver o que está acontecendo (logs)

```bash
sudo docker compose -f deploy/docker-compose.yml logs -f --tail=100 app web
```

### Cópia de segurança do banco

```bash
sudo docker compose -f deploy/docker-compose.yml exec -T postgres pg_dump -U novera novera_aulas > backup-$(date +%F).sql
```

Guarde as cópias fora do servidor. A Oracle também oferece, de graça, cinco backups do disco inteiro (*Block Volume → Backups*).

---

## Capacidade e limites do plano gratuito

| Recurso | Plano gratuito | Uso esperado |
|---|---|---|
| Processador e memória | 2 núcleos ARM, 12 GB | Uma turma de 50 alunos com a voz de todos, a câmera do professor e algumas câmeras de alunos (**estimativa**, a confirmar no ensaio) |
| Tráfego de saída | 10 TB por mês | Cerca de 30 GB por hora de aula com 50 alunos, ou seja, **mais de 300 horas de aula por mês** |
| Disco | 200 GB | Sistema, banco de dados e transcrições, com folga |

**Dicas para turmas cheias:**
- Use **Bloquear câmeras** quando as câmeras dos alunos não forem necessárias. Isso alivia o servidor e a internet dos alunos.
- Várias turmas ao mesmo tempo dividem os mesmos 2 núcleos. Faça o ensaio com o cenário real de vocês.

### Cuidados

- **Máquina ociosa:** a Oracle pode recolher máquinas gratuitas que passem **7 dias** com processador, rede e memória **abaixo de 20%**. Com aulas toda semana o risco é baixo. Fique atento aos e-mails da Oracle e mantenha as cópias de segurança em dia.
- **Regras que mudam:** em junho de 2026 a Oracle reduziu o plano gratuito de 4 para 2 núcleos sem aviso prévio. Se acontecer de novo, a plataforma pode ir para outro servidor com os mesmos passos deste guia.
- **Redes muito restritas:** algumas redes corporativas bloqueiam tudo, exceto a porta 443. Nelas, quadro, mãos e chat funcionam, mas áudio e vídeo podem não conectar. A solução, se for necessária, é ativar um servidor TURN próprio na porta 443, com um subdomínio. Fica como melhoria futura.
