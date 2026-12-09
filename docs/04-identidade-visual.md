# 04 · Identidade visual

Referência: logotipo Novera Academy ([`assets/novera-logo-original.webp`](assets/novera-logo-original.webp)). Os tons abaixo foram **extraídos por amostragem de pixels e agrupamento k-means** do arquivo original (`tools/brand/generate-brand-assets.cjs`). Tokens implementados: [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css).

## Tons extraídos do logotipo

| Origem no logo | Hex | Participação nos pixels de cor |
|---|---|---|
| Letras "NOVER" | `#1D0A37` | 63,6 % |
| Palavra "ACADEMY" / corpo do A | `#5728A5` | 14,7 % |
| Topo do A e swoosh | `#764CCB` (amostras `#764BD5`, `#7244D1`) | 13,8 % |
| Perna direita do A | `#471C8A` | amostra |
| Bordas claras do swoosh | `#D0BBF3` | 3,1 % |

## Paleta

### Primária: Violeta Novera
| Token | Hex | Uso |
|---|---|---|
| `--nv-ink` | `#1D0A37` | tinta da marca, texto em fundo claro, superfície de painéis escuros |
| `--nv-violet-700` | `#471C8A` | estados pressionados, bordas fortes |
| `--nv-violet-600` | `#5728A5` | **botão primário** (texto branco 9,3:1) |
| `--nv-violet-500` | `#7244D1` | destaques, foco, anel de quem está falando |
| `--nv-violet-400` | `#8F6BE0` | informação, ícones ativos no escuro |
| `--nv-violet-300` | `#B49CEE` | links no escuro (8,3:1) |
| `--nv-violet-200` | `#D0BBF3` | lavanda: selos e realces suaves |
| `--nv-violet-100` | `#ECE4FC` | fundos de seleção no claro |
| `--nv-violet-50` | `#F7F3FE` | fundo da tela Início |

### Secundária: Orquídea
Análoga (≈ +35° de matiz a partir do swoosh), usada com parcimônia para **eventos e contagem regressiva**. Ela distingue "o que vem da Novera" dos controles da aula.

| Token | Hex | Uso |
|---|---|---|
| `--nv-orchid-500` | `#C46BDC` | selos de evento, "AO VIVO" (tinta sobre ela 5,6:1) |
| `--nv-orchid-600` | `#A23FBF` | fundo com texto branco (5,3:1) |

### Superfícies
| Tema escuro "Noite Novera" (sala) | Hex | | Tema claro (Início) | Hex |
|---|---|---|---|---|
| `--surface-0` fundo da sala | `#120624` | | fundo | `#F7F3FE` |
| `--surface-1` dock, painéis, bordas | `#1D0A37` | | cartões | `#FFFFFF` |
| `--surface-2` tiles, cartões | `#28124A` | | campos | `#FFFFFF` |
| `--surface-3` hover, campos | `#351A5E` | | hover | `#ECE4FC` |
| texto 1 / 2 / 3 | `#F4EFFD` / `#BFB0DA` / `#9D8CBF` | | texto 1 / 2 | `#1D0A37` / `#5B4A78` |

### Estados
| Estado | No claro (fundo do selo) | No escuro (texto/ícone) | Uso |
|---|---|---|---|
| Sucesso | `#15803D` | `#4ADE80` | conectado, permissão concedida |
| Alerta | `#F2A93B` | `#FFB547` | **mão levantada**, reconectando |
| Erro | `#C2363D` | `#FF7A80` | gravação, sair, falhas |
| Informação | `#5728A5` | `#8F6BE0` | avisos neutros |

### Contraste (WCAG 2.1)
Todos os pares de texto usados passam AA (≥ 4,5:1), e a maioria passa AAA:

| Par | Razão |
|---|---|
| texto-1 `#F4EFFD` / superfície-0 `#120624` | 17,3 |
| texto-2 `#BFB0DA` / superfície-1 `#1D0A37` | 9,1 |
| texto-3 `#9D8CBF` / superfície-1 | 6,0 |
| branco / violeta-600 (botão primário) | 9,3 |
| tinta `#1D0A37` / fundo claro `#F7F3FE` | 16,7 |
| alerta `#FFB547` / superfície-1 | 10,4 |
| tinta / orquídea-500 | 5,6 |

## Tipografia
- **Saira** (variável, eixos peso e largura) é a fonte de display: títulos, nome da sala, rótulos. É a família livre mais próxima do letreiro "NOVERA", com formas quadradas e largas. Rótulos em caixa alta usam espaçamento largo (`letter-spacing: .28em`), ecoando o "A C A D E M Y" do logo.
- **Inter** (variável) é a fonte de interface: texto corrido, botões e listas, pela legibilidade em tamanhos pequenos.
- Ambas são servidas localmente (`@fontsource-variable/*`), sem chamadas a CDNs de terceiros.

## Forma
- Os cantos seguem o **"O" do logotipo** (retângulo de cantos arredondados): controles com raio de 12 px e cartões com 16 px. Os botões do dock são **retângulos arredondados**, não círculos. Essa é uma assinatura visual própria.
- O **swoosh** (curva com degradê `#5728A5 → #7244D1 → #B49CEE`) é o elemento gráfico recorrente: aparece sob o título da Início, no filete das bordas recolhidas e no anel de quem está falando.

## Uso do logotipo
| Arquivo | Quando usar |
|---|---|
| `brand/novera-logo.png` | logotipo completo, cor original, fundo transparente, para superfícies claras |
| `brand/novera-logo-light.png` | versão para fundo escuro: tinta → branco, roxos → lavanda `#C9B3F7` |
| `brand/novera-emblem.png` | emblema (A com a águia) colorido: favicon, avatar padrão |
| `brand/novera-emblem-light.png` | emblema para fundo escuro: dock da sala |

Regras: área de respiro mínima igual à altura do "A" de "ACADEMY". Altura mínima de 24 px para o logotipo completo e 20 px para o emblema. Não aplicar sombra, contorno nem recolorir fora das versões acima.
