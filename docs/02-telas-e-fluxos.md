# 02 · Telas e fluxos

## Mapa de telas

```mermaid
flowchart LR
  H["Início<br/>/"] -- "Criar sala (1 clique)" --> L
  H -- "Agendar aula" --> AG["Formulário de agendamento<br/>(na própria Início)"] -- "link gerado" --> H
  H -- "Entrar com código" --> L
  LINK["Link compartilhado<br/>/sala/XXXX-XXXX"] --> L["Antessala<br/>nome, câmera, mic, redução de ruído"]
  L -- "Entrar na aula" --> S["Sala de aula"]
  S -- "Sair" --> F["Saída<br/>voltar à sala / início"]
  F -- "Voltar" --> L
```

### 1. Início (`/`), tema claro
- **"Criar sala"** é o botão primário. Cria a sala na hora e leva direto à antessala, já como anfitrião.
- **"Agendar aula"** abre um formulário inline: título (opcional), data, horário e duração. O fuso horário é detectado e exibido (padrão `America/Sao_Paulo`). Ao confirmar, aparece um cartão com o link da aula e as formas de enviá-lo (veja *Convite* abaixo), além de *Entrar agora*.
- **"Aulas agendadas"** lista as próximas aulas criadas neste navegador, com contagem relativa ("em 2 dias"). Em produção, a lista vem da conta Novera.
- **"Tem um código?"** aceita o código `XXXX-XXXX` com ou sem hífen, em maiúsculas ou minúsculas.

### 2. Antessala (`/sala/:code`), tema escuro
- Mostra título da sala, agendamento ("começa em 01:12:09" quando futuro) e número de pessoas já na sala.
- Nome (memorizado no navegador), prévia de câmera e liga/desliga de microfone e câmera. **Ambos começam desligados**, porque numa turma cheia entrar mudo é o padrão saudável.
- Interruptor **Redução de ruído** (ligado por padrão).

### 3. Sala de aula, tema escuro "Noite Novera"

```
┌──┬──────────────────────────────────────────────────────┬────────────┬──┐
│▣ │                                                      │ PAINEL     │▣ │
│E │                                                      │ (opcional) │C │
│V │                 PALCO                                │ Pessoas    │O │
│E │   modo Vídeos: grade paginada (até 25 por página)    │ Mãos       │M │
│N │   modo Quadro: quadro 16:9 + faixa vertical de vídeo │            │U │
│T │                                                      │            │N │
│O │                                                      │            │I │
│S │                                                      │            │C │
├──┴──────────────────────────────────────────────────────┴────────────┴──┤
│ [⏱ Próximo: Aulão · 01:12:09 ▴]   [🎙][📷][✋][▦ Quadro]   Cálculo I · [👥][✋3][Sair] │
└──────────────────────────────────────────────────────────────────────────┘
  ↑ aba Novidades & próximos eventos (canto inferior esquerdo, sempre visível)
```

### 4. Convite (enviar o link aos alunos)
O mesmo bloco aparece no cartão de aula agendada e na sala:
- **Link da aula** em destaque (`https://seu-endereço/sala/XXXX-XXXX`), selecionável para copiar à mão.
- **Copiar link**: o botão confirma com *Link copiado*.
- **WhatsApp**: abre o WhatsApp com a mensagem pronta (título, data se for agendada e link). A pessoa escolhe o contato ou o grupo da turma.
- **E-mail**: abre o programa de e-mail com assunto e texto prontos.
- **Mais opções**: o menu de compartilhar do sistema, quando o aparelho oferece (celulares).

Na sala, o convite é um cartão no canto inferior esquerdo do palco:
- Abre **sozinho** quando o anfitrião entra numa sala vazia (*Sua sala está pronta*).
- Depois, abre pelo botão **Convidar** do dock (telas largas) ou por *Convidar alunos* no topo do painel *Pessoas* (qualquer tela).
- Fecha no X ou com Esc. Lembra que qualquer pessoa com o link pode entrar, até 50 alunos.

**Por que bordas laterais (e não superior/inferior):** em telas 16:9, o palco 16:9 é limitado pela **altura** (a barra de controles já consome altura). Sobra uma faixa horizontal vazia, o *pillarbox*. As bordas (57 px a de Eventos, que mostra as artes dos eventos, e 44 px a de Comunicados) ocupam exatamente essa sobra **sem encolher o vídeo nem o quadro**. Uma faixa superior roubaria altura e reduziria o palco.

**Bordas Novera:**
- A borda **esquerda** mostra **Eventos** (data no bloco, selo "AO VIVO" quando em andamento). A **direita** mostra **Comunicados** (selo "NOVO" até a primeira passada do mouse).
- Cada item é um **link** (abre em nova aba). Ao passar o mouse ou focar com teclado, aparece um cartão com título, resumo e data/contagem, por cima do palco e sem empurrar o layout.
- **Recolhíveis:** o botão no rodapé da borda a reduz a um filete de 8 px com uma alça para reabrir. A preferência é lembrada por navegador.

**Aba "Novidades & próximos eventos"** (canto inferior esquerdo, sempre visível):
- No estado compacto, mostra o próximo evento com **contagem regressiva ao vivo** (`em 2d 05h` → `01:12:09` → `AO VIVO`), além de um ponto quando há novidades não vistas.
- Ao abrir, mostra a lista de próximos eventos (cada um com sua contagem e link) e as novidades da Novera (com link). Fecha com Esc ou clique fora.

## O que cada papel vê e pode fazer

Há dois papéis na sala: **anfitrião** (normalmente o professor; exatamente um por sala) e **participante** (alunos).

| Capacidade | Anfitrião | Participante |
|---|:---:|:---:|
| Ligar/desligar o próprio mic e câmera | ✅ | ✅ (câmera travada se bloqueada) |
| Levantar/baixar a própria mão | — | ✅ e vê sua posição na fila |
| Ver a fila de mãos (ordem de chegada, tempo de espera) | ✅ | — |
| Chamar / dispensar mão, baixar todas | ✅ | — |
| Alternar o palco entre Vídeos e Quadro (para todos) | ✅ | — |
| Desenhar no quadro | ✅ sempre | 🔒 só com permissão |
| Liberar/revogar quadro por aluno ou para todos | ✅ | — |
| Desfazer os próprios traços | ✅ | ✅ |
| Apagar traço de outro / limpar quadro | ✅ | — |
| Ligar o próprio microfone e a própria câmera | ✅ | ✅ à vontade, salvo se o anfitrião bloquear |
| Silenciar todos | ✅ | — |
| Bloquear/liberar microfone de um ou de todos | ✅ | — |
| Bloquear/liberar câmera de um ou de todos | ✅ | — |
| Ver bordas Novera e aba de eventos | ✅ | ✅ |

## Fluxos principais

### Professor
1. Na Início, clica **Criar sala** (ou agenda e depois entra pelo link). O navegador guarda a *chave de anfitrião* e, ao entrar, o servidor o reconhece como anfitrião.
2. **Convida a turma:** ao entrar na sala vazia, o cartão *Sua sala está pronta* mostra o link e os botões *Copiar link*, *WhatsApp* e *E-mail*. Numa aula agendada, o professor pode enviar o link com antecedência, já no cartão de agendamento.
3. Na sala, o dock mostra os controles de anfitrião: **Quadro** (troca o palco de todos), **Convidar**, **Pessoas** e **Mãos** (com contador).
4. **Quadro:** ativa o modo Quadro e desenha com caneta, marca-texto ou borracha, em 7 cores e 3 espessuras, com desfazer (Ctrl+Z) e limpar.
5. **Participação no quadro:** no painel *Pessoas*, o lápis de cada aluno concede ou revoga o acesso. *Quadro livre para todos* abre para a turma inteira e zera exceções individuais. Revogar encerra na hora o traço em andamento do aluno.
6. **Mãos:** o painel *Mãos* lista por ordem de chegada com tempo de espera. *Chamar* baixa a mão e avisa o aluno que ele pode falar. *Quadro* concede o desenho direto da fila. *Dispensar* e *Baixar todas* completam o painel.
7. **Moderação:** no topo do painel *Pessoas* ficam *Silenciar todos*, *Bloquear microfones* / *Liberar microfones* e *Bloquear câmeras* / *Liberar câmeras*. Por pessoa, há botões para bloquear o microfone e a câmera. O aluno bloqueado vê o botão travado com um cadeado e não consegue religar; *Chamar* uma mão levantada libera o microfone daquele aluno.
8. **Anfitrião fixo:** só quem criou a sala tem os controles, durante toda a aula; não há como passar o papel para outra pessoa. Ao clicar *Sair* sendo anfitrião, a sala avisa que a turma fica sem moderação até ele voltar pelo mesmo link, no mesmo navegador.

### Aluno
1. Recebe o link (por WhatsApp, e-mail ou onde o professor colar), informa o nome na antessala e entra com mic e câmera desligados.
2. Vê o palco definido pelo professor. Se o quadro estiver aberto sem permissão, aparece o selo *Somente visualização: levante a mão para pedir o quadro*.
3. **Levantar a mão:** o botão muda para *Na fila · 3º*. Quando o professor chama, aparece um aviso.
4. Ao receber permissão, a barra de ferramentas do quadro surge e o aluno desenha em tempo real para todos (outros veem o nome dele na ponta do traço).
5. Se for silenciado ou tiver a câmera bloqueada, recebe um aviso. A câmera fica travada (cadeado) até o professor liberar.
6. Pode explorar eventos e comunicados nas bordas e na aba de novidades sem sair da aula (os links abrem em nova aba).

### Reconexão e queda
- Ao cair, o participante fica 60 s como "reconectando" para os outros, mantendo papel, mão e permissões. Passado esse tempo, sai da lista.
- Se o anfitrião cair, o papel continua reservado para ele. Ao voltar, retoma o controle. (A sucessão automática está nas pendências.)
- Abrir a mesma sessão em outra aba encerra a anterior, com o aviso "Sessão aberta em outra aba".
