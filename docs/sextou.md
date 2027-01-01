# Sextou

Jogo de cartas com escolha simultânea para 2 a 10 pessoas, inspirado em 6 nimmt!. Nome, tema, textos e ilustrações são próprios. Está em Beta: salas gratuitas, fora dos rankings, com bots nas vagas do lobby.

## Regras

- O baralho tem 104 cartas. Cada pessoa recebe dez e outras quatro abrem as mesas.
- Todos escolhem uma carta ao mesmo tempo. Depois da revelação, elas são resolvidas da menor para a maior.
- A carta vai para a mesa cuja última carta seja menor e mais próxima. Quem coloca a sexta paga as cinco anteriores, e a sexta recomeça a mesa.
- Uma carta menor que o final de todas as mesas não cabe em nenhuma: quem jogou escolhe qual pagar.
- Custos em contas: 55 custa 7; os demais múltiplos de 11, 5; dezenas, 3; finais 5, 2; as outras, 1.
- A partida termina na rodada em que alguém chega ao limite. Vence o menor total; o empate divide a vitória.

O 67 e o 69 têm animação e aviso próprios, mas custam 1 conta. Pontuação diferente para os dois é uma ideia futura, sem valores definidos.

## Sala

| Opção | Valores | Padrão |
| --- | --- | --- |
| Fim da partida | 66 ou 33 contas; 1, 3 ou 5 rodadas | 66 contas |
| Tempo por carta | 10, 20, 30 ou 45 s | 20 s |
| Baralho curto | Só as cartas que serão distribuídas (jogadores × 10 + 4), para 2 a 4 pessoas | Desligado |

## Decisões de comportamento

- Marcar uma carta já a envia ao servidor como rascunho. Se o tempo acabar, ela vale; sem marca, sai uma da mão ao acaso. Rascunhos ficam fora do replay.
- Dá para trocar a carta até a última pessoa confirmar.
- Quem precisa escolher uma mesa tem 15 segundos; depois disso, paga a mais barata.
- O placar da rodada avança quando todos confirmam ou após 12 segundos.
- Quem sai é substituído por um bot, que herda a mão e a carta marcada.
- A modalidade Casual fica de fora: com várias pessoas no mesmo aparelho, o prazo da escolha correria para todas ao mesmo tempo.
- “Esconder mão” cobre as cartas de quem transmite a tela. A preferência fica no navegador.

## Implementação

- Contrato e regras puras, como custo e mesa de destino, em `packages/shared/src/sextou.ts`. Motor, bot e driver em `apps/api/src/modules/games/sextou`.
- O servidor resolve uma carta por passo, então jogadores, espectadores e replay veem a mesma sequência. Os intervalos estão em `sextouTiming`.
- Cada comando leva rodada e jogada; um comando atrasado é recusado.
- Mão e carta escolhida só chegam à própria pessoa. A projeção pública mostra apenas quem já confirmou.
- Ilustrações em `apps/web/public/games/sextou`, sem número nem custo, que são desenhados por `card.tsx`. O 67 e o 69 ficam em `moving-art.tsx` porque se movem. Cartas comuns alternam entre as ilustrações do mesmo custo.
- A migration `0085_sextou` cadastra o jogo desativado. Para liberar, envie a capa e ative o jogo em Admin → Jogos. Desativar no mesmo lugar impede novas salas e também novas jogadas nas que estiverem abertas.
