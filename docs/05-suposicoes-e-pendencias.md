# 05 · Suposições e pontos para confirmação

Quando o briefing não dizia algo, adotamos a opção mais razoável e seguimos em frente. Este documento lista o que **o cliente já decidiu** e o que **ainda precisa de confirmação**.

---

## Decisões do cliente

| Data | Decisão | Consequência |
|---|---|---|
| 08/12/2026 | **Custo zero:** nenhuma assinatura de serviço de mídia. O servidor das aulas roda na **Oracle Cloud Always Free** | Sem filtro Krisp. A Oracle não cobra o cartão sem a atualização da conta para *Pay As You Go* ([guia 08](08-servidor-na-oracle.md#cuidados)) |
| 08/12/2026 | **Até 50 alunos simultâneos** por sala (não 150) | Limite de 51 conexões (50 alunos + professor), aplicado no servidor |
| 08/12/2026 | **Sem gravação de tela nem geração de vídeo** | Item 10 do briefing sai do escopo; o servidor fica sem o componente de gravação (o mais pesado) |
| 08/12/2026 | **Sem LiveKit e sem API externa** para voz e vídeo | SFU próprio (mediasoup) dentro do servidor da plataforma; sinalização pelo canal da aula; sem STUN/TURN de terceiros |
| 08/12/2026 | A plataforma serve para o professor **compartilhar material e atividades em tempo real**, **com voz e vídeo** ao vivo | Áudio e vídeo continuam no escopo, via SFU próprio |
| 09/12/2026 | **Só quem cria a sala controla a aula**, sem transferência | O item 5 do briefing (transferir anfitrião) sai do escopo. Quadro, mãos e moderação são só do anfitrião; alunos veem tudo |
| 09/12/2026 | Alunos **ligam microfone e câmera à vontade**, mas o anfitrião pode **bloquear os dois** | Bloqueio rígido de microfone (por aluno e da turma), igual ao da câmera, imposto também no SFU |
| 09/12/2026 | O anfitrião **pode liberar o quadro** para um aluno ou para a turma | Mantido como estava |
| 09/12/2026 | **Hospedagem:** GitHub, **Vercel** (site) e **Supabase** (dados). A Oracle fica **só para voz e vídeo** | Vercel e Supabase não repassam vídeo para 50 alunos; vídeo direto entre aparelhos, serviço externo e "sem vídeo" foram descartados. Guias [06](06-banco-na-supabase.md), [07](07-site-na-vercel.md) e [08](08-servidor-na-oracle.md) |
| 09/12/2026 | **Nenhum dado de aluno é gravado**, em lugar nenhum, e **sem fotos** | O banco guarda só salas, agenda e eventos. Participações, auditoria de moderação, quadro e transcrição saem do banco; logs sem IP; o nome digitado fica só na aba aberta |
| 09/12/2026 | **Escopo:** o site serve para assistir às aulas, os alunos interagirem e a professora compartilhar o material em tempo real. Nada além disso | Transcrição sai do escopo (gravaria a fala dos alunos). Os demais itens futuros (7, 8, 9 e 14) precisam ser reconfirmados |

---

## Pontos em aberto

Cada item traz três partes:
- **Adotado:** o que foi feito ou assumido.
- **Confirmar:** a pergunta para o cliente.
- **Impacto:** o que muda se a resposta for outra.

### 1. Produto e regras da aula

#### 1.1 Login e identidade
- **Adotado:** ainda não há login.
  - Cada aba do navegador gera um id secreto, e a pessoa informa o nome na antessala.
  - Quem cria a sala recebe uma **chave de anfitrião de uso único**, guardada no navegador.
- **Confirmar:**
  - A identidade virá do **SSO Novera**?
  - Os papéis professor e aluno vêm da conta Novera?
  - Quem pode criar salas: qualquer pessoa com o link da plataforma ou só professores?
- **Impacto:** médio. O ponto de troca é isolado (`deriveIdentity` e a rota de entrada).
  - Até lá, **qualquer pessoa que abrir o endereço pode criar uma sala**. Isso não tem custo, mas usa o servidor gratuito.

#### 1.2 Material pronto no quadro (PDF, slides, imagens)
- **Adotado:** hoje o quadro aceita só desenho à mão livre.
- **Confirmar:** o professor precisa **levar material pronto** para a aula, como abrir um PDF ou slides no quadro e desenhar por cima? Isso não estava entre os 14 itens, mas parece central para "compartilhar material".
- **Impacto:** médio. O material entraria pelo canal de aplicação (sem custo de mídia). É material da professora, não dado de aluno; ficaria guardado só durante a aula ou no Storage da Supabase, conforme a escolha.
- **Nota (09/12/2026):** o cliente reafirmou que compartilhar material em tempo real é uma das funções centrais do site.

#### 1.3 "Salas de conversação em grupo"
- **Adotado:** interpretamos como **breakouts**, isto é, subgrupos temporários dentro da aula, com volta à sala principal.
- **Confirmar:** vocês também querem salas permanentes, fora do horário da aula?

#### 1.4 Fundos temáticos
- **Adotado:** o tema muda o **fundo e as margens da sala**, escolhido pelo anfitrião para todos. Não é um fundo virtual atrás da câmera de cada pessoa.
- **Confirmar:** é isso, ou vocês esperam fundo virtual na câmera?
- **Impacto:** o fundo virtual exige IA no dispositivo de cada aluno e pesa em computadores fracos.

#### 1.5 Participação no quadro
- **Adotado:**
  - O anfitrião sempre desenha.
  - Alunos desenham com permissão individual ou com "Quadro livre para todos".
  - Cada aluno desfaz só os próprios traços.
  - O anfitrião apaga qualquer traço e limpa o quadro.
- **Confirmar:** alunos devem poder apagar traços de outros alunos quando o quadro estiver livre?

#### 1.6 Microfone e câmera ao entrar
- **Adotado:** todos entram com microfone e câmera **desligados por padrão**, e podem ligá-los na antessala.

#### 1.7 Silenciar e bloquear
- **Decidido (09/12/2026):** *Silenciar todos* é **brando** (cada aluno pode religar). *Bloquear microfone* e *Bloquear câmera* são **rígidos**: só o anfitrião libera.
- **Adotado:** *Chamar* uma mão levantada libera o microfone daquele aluno, se estava bloqueado.

#### 1.8 Quando o anfitrião cai ou sai
- **Adotado:** o papel continua com ele e volta quando ele reentra pelo mesmo navegador. Não há sucessão automática nem transferência (decisão de 09/12/2026).
- **Atenção:** a chave de anfitrião fica no navegador onde a sala foi criada. Se o professor criar a sala num computador e tentar entrar como anfitrião pelo celular, entrará como participante. Com o SSO Novera (item 1.1), isso passa a seguir a conta do professor.

#### 1.9 Transferência de anfitrião
- **Decidido (09/12/2026):** não existe. Só quem criou a sala controla a aula.

#### 1.10 Fila de mãos
- **Adotado:** a fila segue a ordem de chegada. "Chamar" baixa a mão e avisa o aluno, e o quadro pode ser liberado direto da fila.

### 2. Integração com o ecossistema Novera

#### 2.1 Eventos e comunicados das bordas
- **Adotado (09/12/2026):** a equipe edita uma **tabela no painel da Supabase** (`eventos_e_comunicados`), sem entrar no servidor. As artes ficam no bucket público `eventos` do Storage. A mudança aparece nas salas em até 3 minutos.
  - Se um dia houver uma API do CMS Novera, basta configurar `NOVERA_FEED_URL`.
  - Passo a passo: [guia 06](06-banco-na-supabase.md#editar-eventos-e-comunicados).
- **Confirmar:** os links e as datas reais do Desafio dos 21 dias, da Reserva antecipada 2027 e da English Movie Night (hoje provisórios).

#### 2.2 Duração padrão de evento
- **Adotado:** sem `endsAt`, o evento dura **1 hora**.

#### 2.3 Domínio
- **Situação (08/12/2026):** a Novera ainda não tem domínio e vai criar um depois.
- **Por que é necessário:** os navegadores só liberam câmera e microfone em endereços com HTTPS, e o certificado HTTPS gratuito exige um nome de domínio. **Sem domínio, a plataforma não vai ao ar.**
- **Adotado:** o servidor das aulas usa um endereço próprio, por exemplo `aulas.seudominio.com.br`. O site pode ficar no endereço da Vercel ou num domínio próprio.
- **Custo:** registrar um domínio próprio tem uma taxa anual pequena. É o único item fora do "100% gratuito".
  - A alternativa sem custo é um subdomínio gratuito (por exemplo, DuckDNS), menos profissional.
  - O script de instalação aceita qualquer um dos dois.
- **Enquanto isso:** o [guia 06](06-banco-na-supabase.md) (Supabase), o [guia 07](07-site-na-vercel.md) (Vercel) e os passos 1 a 3 do [guia 08](08-servidor-na-oracle.md) (conta e máquina na Oracle) já podem ser feitos.

#### 2.4 Identidade visual
- **Adotado:** a paleta veio do logotipo. A cor secundária "Orquídea" e as fontes Saira e Inter são propostas nossas.
- **Confirmar:** existe guia de marca ou fontes oficiais?

#### 2.5 Lista de aulas agendadas
- **Adotado:** até existir login, a lista "Aulas agendadas" fica no navegador de quem agendou.

### 3. Servidor e privacidade

#### 3.1 Capacidade do servidor gratuito
- **Adotado:** 2 núcleos ARM e 12 GB devem comportar uma turma de 50 com a voz de todos, a câmera do professor e algumas câmeras de alunos.
- **Confirmar:** quantas **turmas ao mesmo tempo** vocês esperam? Os 2 núcleos são divididos entre elas.
- **Impacto:** é preciso um **ensaio com carga** antes da primeira turma cheia. Se não couber, a saída é um servidor pago de preço fixo, com o mesmo código.

#### 3.2 Redes muito restritas
- **Adotado:** a voz e o vídeo usam UDP 7882–7883 e, como alternativa, TCP nas mesmas portas. Não há TURN na porta 443.
- **Confirmar:** os alunos assistem de redes corporativas ou escolares muito fechadas?
- **Impacto:** nelas, o quadro e as mãos funcionam, mas o vídeo pode não conectar. A solução, ainda gratuita e sem serviço externo, é ativar um TURN próprio na porta 443 com um subdomínio.

#### 3.3 Transcrição automática
- **Decidido (09/12/2026):** fora do escopo. Transcrever a aula gravaria a fala dos alunos, o que contraria a decisão de não gravar nenhum dado de aluno.

#### 3.4 Cancelamento de ruído
- **Adotado:** o do navegador (já funciona), mais um reforço gratuito (RNNoise) no dispositivo do aluno. O Krisp fica de fora por ser pago.

#### 3.5 Dispositivos
- **Adotado:** web responsiva para as versões atuais de Chrome, Edge, Firefox e Safari, em computador e celular. Sem aplicativo de loja.

---

## Estado atual da implementação

| Item do briefing | Situação |
|---|---|
| 1 · Quadro em tempo real | **Implementado e testado** (testes automatizados e duas abas no navegador) |
| 2 · Alunos no quadro com permissão do professor | **Implementado e testado** |
| 3 · Levantar a mão e fila de ajuda | **Implementado e testado** |
| 4 · Criar sala imediata e agendar | **Implementado e testado**, com convite: copiar link, WhatsApp e e-mail |
| 5 · Transferir anfitrião | **Fora do escopo** (decisão do cliente: só quem cria a sala controla a aula) |
| 6 · Silenciar todos, bloquear microfone e vídeo | **Implementado e testado**, inclusive a imposição no servidor de mídia (testes automatizados e duas abas: o microfone e a câmera bloqueados são cortados e o aluno não consegue religar) |
| Bordas de eventos e comunicados, aba "Novidades" com contagem regressiva | **Implementado e testado.** Em produção, os dados vêm da tabela da Supabase (leitura testada com dados simulados; ainda não com um projeto Supabase real) |
| 12 · Cancelamento de ruído | **Nível do navegador implementado**; reforço RNNoise descrito |
| 13 · Capacidade (agora 50 alunos) | **Implementado:** limite de 51 conexões, grade paginada, simulcast e adaptive stream. Sem ensaio com carga |
| Voz e vídeo entre participantes | **Implementado e testado neste computador:** SFU próprio (mediasoup), sem LiveKit e sem serviço externo. Duas abas trocaram vídeo e som nos dois sentidos, com o destaque de quem fala. Falta testar com pessoas em redes diferentes, na Oracle (passo 7 do guia) |
| Hospedagem: Supabase, Vercel e Oracle | **Pacote e guias prontos** (06, 07 e 08). Site e servidor em endereços diferentes testados neste computador. Ainda não executado com uma Supabase, uma Vercel e um servidor reais |
| 7 · Salas em grupo e breakouts | Arquitetura definida; não implementado |
| 8 · Chat e atividades interativas | Arquitetura definida; não implementado |
| 9 · Enquetes, perguntas e tarefas | Arquitetura e modelo definidos; não implementado |
| 10 · Gravação | **Fora do escopo** (decisão do cliente) |
| 11 · Transcrição | **Fora do escopo** (gravaria a fala dos alunos) |
| 14 · Fundos temáticos | Arquitetura definida; não implementado |

### Limitações conhecidas desta base
- **Em desenvolvimento, sem `DATABASE_URL`, as salas ficam em memória** e somem quando o servidor reinicia. Na instalação da Oracle o PostgreSQL já vem configurado.
- **O quadro e a presença vivem na memória do servidor.** Reiniciar o servidor no meio da aula apaga o quadro daquela aula (a tabela `BoardSnapshot` já está modelada para resolver isso).
- **Em desenvolvimento, abas do mesmo navegador compartilham a chave de anfitrião.** Só a primeira aba que entra vira anfitriã.
