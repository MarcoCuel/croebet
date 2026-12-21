# Solo

## Escopo e referência

Disponível em Beta gratuito para contas ativas, com histórico separado das estatísticas oficiais. Administradores e desenvolvedores também podem criar testes privados e convidar participantes. Usa salas, persistência, abandono para bot, histórico, duração e replay compartilhados. Catálogo inserido incrementalmente pela migration `0039_solo_development.sql`, sem alterar partidas existentes. A migration `0040_bind_solo_module.sql` vincula um cadastro anterior com slug `solo` e identificador de placeholder ao motor, preservando ID, apresentação, publicação e históricos; não reinterpreta registros vinculados a outro jogo.

Referência: [Solo do Board Game Arena](https://boardgamearena.com/gamepanel?game=solo), incluindo seu resumo em português. Não usar como substituto a edição posterior do manual com Trinca+, Presente ou Proteção. Motor/driver em `apps/api/src/modules/games/solo`; contratos em `packages/shared/src/solo.ts`; apresentação em `apps/web/features/games/solo`.

## Regras

2–10 participantes, 8 cartas por pessoa. Baralho clássico de 112 cartas: duas cópias de 1–9 por cor, duas de Pular/Inverter/+2 por cor, uma de Trocar mãos por cor e quatro de cada coringa (Escolher cor, +4 e Rodízio). A distribuição começa na primeira vaga sorteada e segue em ciclos. Abre-se o descarte até uma carta numérica. Cores na mesa 2D: vermelho, roxo, verde e azul. O identificador histórico `yellow` corresponde ao roxo para preservar a compatibilidade de partidas e replays.

Na vez, jogar cor, número ou símbolo correspondente; coringas combinam com qualquer carta. Comprar uma carta é permitido mesmo tendo jogada. Após uma compra normal, a barra de ações oferece “Passar” e, se a carta comprada for válida, “Jogar carta”. Uma intervenção idêntica ao topo continua possível. Não há Trinca+. Cartas idênticas (mesma cor e número/símbolo) podem ser jogadas fora da vez; o turno segue a partir de quem interveio, respeitando o efeito jogado.

Pular remove a próxima vez. Inverter muda o sentido, inclusive com dois participantes, sem acrescentar um efeito de Pular. +2 acumula somente com +2; +4 somente com +4. Quem paga a penalidade mantém sua vez normal. +4 também escolhe a cor, sem desafio do Uno. Trocar mãos exige alvo e mantém o próximo jogador da sequência normal, conforme a versão BGA. Rodízio transfere todas as mãos no sentido atual e permite qualquer carta na jogada seguinte.

O botão de anúncio pode acompanhar a jogada que deixa uma carta, ou ser usado enquanto o aviso está pendente. A próxima compra/descarte aplica automaticamente duas cartas a quem esqueceu. Bots anunciam Solo; suas escolhas e intervenções usam somente suas próprias projeções. A última carta encerra a rodada antes de resolver seu efeito.

Duração configurável: uma rodada, 3 ou 4 rodadas, ou limite de 100/250/500 penalidades. Números valem seu valor; Inverter 10; Pular 20; +2/Trocar mãos 30; Escolher cor/Rodízio 40; +4 50. Vence a menor penalidade, com empates compartilhados. Estado guarda penalidades positivas; resumo e placar compartilhado usam o equivalente negativo, preservando a ordenação existente.

## Adaptações online e privacidade

O servidor serializa intervenções por versão e lock da sala; uma disputa recusa o comando obsoleto e exige ressincronização, sem reaplicação automática. Nas mesas com jogadores, cada ação automática do bot espera pelo menos 1 segundo desde a última atualização. A espera é de 2,4 segundos quando um humano puder agir, incluindo na própria vez, ao jogar uma carta idêntica fora da vez ou ao anunciar Solo. O início automático da próxima rodada também mantém 2,4 segundos para leitura do placar. Testes só com bots preservam pausa e avanço manual. Desconectar não abandona nem passa a vez humana.

Quando o baralho acaba, embaralhar os descartes preservando o topo. Se todas as cartas estiverem nas mãos, comprar não inventa cartas; um ciclo completo de passes sem reposição encerra a rodada pela menor penalidade de mão. Esta resolução de bloqueio é uma adaptação explícita da implementação online.

Durante a rodada, cada destinatário recebe somente sua mão, descartes e contagens adversárias. Eventos/recibos não persistem o payload privado de compra nem ações disponíveis; o replay consome a projeção pública. As mãos são abertas ao encerrar a rodada para conferir a pontuação. Identidades visuais de cartas ocultas são locais à apresentação, sem consultar o snapshot privado do servidor.

## Interface da mesa

A [mesa 2D compartilhada](frontend-architecture.md#mesas-de-cartas-2d) apresenta baralho, descarte, sentido, cor ativa e penalidade. Usa o mesmo estado confirmado para assentos, alvos, intervenções, anúncios, trocas e rodízio. A carta anterior permanece visível no descarte até a nova chegar. Compras saem do baralho em sequência, inclusive penalidades e reposição de descarte. A distribuição segue a ordem das vagas e termina abrindo o descarte. Na troca e no rodízio, todas as mãos envolvidas viajam juntas, mantendo a sobreposição de cada grupo durante o trajeto. Quando uma penalidade é comprada na mesma jogada de transferência, suas cartas chegam ao grupo de origem antes de ele viajar. A acomodação final ajusta o grupo ao tamanho e à ordenação da mão de destino.

No jogo ao vivo, revisões privadas contíguas do Socket.IO entram em uma fila curta de apresentação. Uma confirmação repetida mantém a animação atual. Reconexões, lacunas de versão e filas atrasadas retomam a partir da projeção confirmada. O servidor continua aplicando seus próprios tempos para bots. Os comandos podem ser enviados durante a animação quando a projeção exibida corresponde à última versão confirmada.

Os assentos e a lista lateral mostram um ícone com o número de cartas na mão de cada jogador em todos os modos. Nos modos com várias rodadas ou limite de pontos, também mostram os pontos acumulados. Junto ao descarte, um indicador mostra o limite da partida por pontos ou o progresso das rodadas concluídas, a partir de `0/3` ou `0/4`. Após a última jogada da partida, o modal compartilhado abre automaticamente e mostra a classificação, o total de pontos perdidos e a perda da última rodada por jogador.

A mão local se agrupa por cor e, dentro do grupo, por valor crescente. Coringas sem cor ficam no fim. A área da mão local mantém as mesmas dimensões e o mesmo respiro nas bordas ao comprar ou descartar. As cartas se reorganizam no centro enquanto couberem. O espaçamento diminui até expor uma faixa mínima por carta. Mãos maiores rolam na horizontal, mantendo tamanho e acesso por toque e teclado.

As mãos reveladas dos adversários usam a mesma sobreposição em qualquer contagem para deixar os valores e símbolos no canto visíveis. Se a mão não couber no assento, ela pode ser rolada na horizontal.

A mesa 2D exibe as frentes em PNG com transparência e aplica os tokens `brand`, `secondary`, `tertiary` e `quaternary` sob a arte. As cartas numéricas usam o arquivo do próprio valor, de `1.png` a `9.png`. A cor ativa e os botões de escolha seguem a mesma paleta. +4 e Escolher cor mantêm fundo neutro e mostram as quatro cores na ilustração. O baralho e as cartas ocultas usam um recorte central de `card.png` para preencher o verso. Rodízio usa `rotate.png` e Inverter usa `reverse.png`.
