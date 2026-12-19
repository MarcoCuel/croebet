# Love Letter

## Escopo

Disponível exclusivamente em partidas de desenvolvimento. Administradores abrem diretamente o modo dev, mesmo sem `teste=1` na URL; o switch permanece ligado e desabilitado enquanto não existir modo normal. O catálogo continua com a indicação “Em breve”; apenas administradores criam e iniciam lobbies, e convidados participam sem movimentação de Croins ou estatísticas. Infraestrutura em [Partidas de desenvolvimento](backend-architecture.md#partidas-de-desenvolvimento).

## Modos

| Modo | Edição | Jogadores | Baralho | Fichas para vencer |
| --- | --- | --- | --- | --- |
| Clássico | Original (2012) | 2–4 | 16 cartas, valores 1–8 | 7 / 5 / 4 para 2 / 3 / 4 jogadores |
| Moderno | Segunda Edição (2019) | 2–6 | 21 cartas, valores 0–9 | 6 / 5 / 4 / 3 / 3 para 2 / 3 / 4 / 5 / 6 jogadores |

O Clássico desempata pela soma dos descartes antes de dividir a vitória. O Moderno divide empates de mão e inclui Espiã e Chanceler; a ficha da Espiã depende de sobrevivência e não equivale a vencer a rodada. Preparação retira uma carta oculta e, com duas pessoas, outras três abertas. O primeiro jogador é sorteado; entre vencedores empatados da rodada anterior, sorteia-se o próximo primeiro jogador.

Referências: [regras clássicas de 2–4 jogadores, publicadas na edição Premium](https://images-cdn.zmangames.com/us-east-1/filer_public/06/8d/068d4a49-8501-4e6d-b505-64341d6680eb/aeg_loveletterprem_small.pdf) e [manual de 2019](https://images.zmangames.com/filer_public/5b/6c/5b6c17d7-7e0e-4b70-a311-9a6c32066010/ll-rulebook.pdf). Não usar a variante clássica de 2019 como substituta das regras de 2012.

## Execução e informação privada

Motor em `apps/api/src/modules/games/love-letter/engine.ts`, contratos em `packages/shared/src/love-letter.ts` e integração em `apps/web/features/games/game-session.tsx`. O servidor valida cartas, alvos, proteção, Condessa obrigatória, eliminação, escolha e ordem de devolução do Chanceler, rodadas e fichas. Bots escolhem entre ações legais usando a projeção da própria vaga, sem acesso ao baralho ou às mãos adversárias. A API envia mão e informações de Sacerdote/Barão apenas ao respectivo jogador; espectadores recebem descartes e contagens. Logs públicos não revelam cartas privadas.

## Interface da mesa

`apps/web/features/games/love-letter/love-table.tsx` controla decisões e `love-scene.tsx` compõe a [mesa 2D compartilhada](frontend-architecture.md#mesas-de-cartas-2d). O contorno de turno envolve todo o assento ativo, incluindo identificação, fichas e cartas, como no Coup. Cada assento tem uma fileira de cartas com os descartes públicos à esquerda e a mão à direita, no mesmo tamanho. Os descartes se sobrepõem pela metade da largura de cada carta. Os badges de eliminado e protegido ficam ao lado do nome. A mão local permanece visível fora da própria vez, usa cartas maiores, mantém a ordem do motor e acompanha a barra de ações. Fileiras longas rolam horizontalmente, com a mão local visível primeiro. O baralho e a reserva de fichas ficam lado a lado no centro da pílula. As fichas conquistadas ficam empilhadas junto às cartas, com o placar ao lado do nome e no painel de jogadores, no padrão visual do Coup. A compra usa a carta confirmada no início da vez. A API define as cartas e os alvos selecionáveis na mesa, no painel ou pela busca de nome e número do assento.

Quando o Guarda tem somente um alvo válido, os palpites legais aparecem diretamente junto à mão local. Essas opções são cartas sintéticas. No Chanceler, a primeira seleção indica a carta a manter e as seguintes formam a ordem de devolução. Cartas iguais continuam distinguíveis pela posição. Rei, descartes e devoluções preservam a identidade visual quando a projeção permite.

Padre (Sacerdote) e Barão abrem uma inspeção persistida pelo motor, antes de passar a vez ou comprar outra carta. O Padre mostra a carta do alvo; o Barão mostra as duas cartas restantes lado a lado. As cartas saem visualmente das mãos e ocupam temporariamente uma camada central de revelação sobre a área do baralho e das moedas, que ficam ocultos durante a inspeção sem alterar o espaço da mesa, com identificação do dono, sem alterar posse nem virar descartes. As frentes do Padre são enviadas apenas a quem o jogou; as do Barão, apenas aos dois envolvidos. Os demais jogadores e espectadores recebem versos e a indicação de espera, sem valores privados em frames, recibos ou histórico público.

“Continuar” é a única ação legal durante a inspeção e não tem prazo automático. Quem jogou controla a confirmação; no Barão jogado por bot contra humano, o alvo humano confirma. Bots sem observador humano envolvido confirmam automaticamente. O servidor autoriza, persiste e deduplica esse comando pelo fluxo comum de partidas. Recarregar, ocultar a aba ou reconectar não encerra a inspeção. Confirmar devolve visualmente as cartas; no Barão, o motor então aplica a eliminação por menor valor (empate mantém ambos) e continua o turno. Abandonar transfere o controle ao bot conforme o fluxo existente. Snapshots anteriores sem o novo campo continuam válidos; não há migração ou reset de partidas.

O executor resolve cada ação atomicamente e interrompe as automações ao encontrar uma decisão humana. `use-game-playback.ts` apresenta frames públicos em sequência nas simulações só de bots e para espectadores, aguardando cada movimento antes de avançar. Quando há uma mão privada na mesa ao vivo, usa as projeções autorizadas confirmadas para mantê-la visível durante as jogadas dos adversários. Os movimentos ligam esses estados sem preencher cartas a partir de frames públicos ou inferir valores privados. Os replays pessoal e administrativo usam a mesma mesa, o painel, o histórico e os controles de reprodução. Ambos recebem a projeção pública. Frames e recibos preservam o sigilo das mãos ocultas, dos valores de inspeção e da ordem do Chanceler. O histórico usa miniaturas das cartas jogadas.

O catálogo de cartas fica em `/admin/jogos/laboratorio/love-letter`, acessível pelo laboratório. Mostra ambas as edições, quantidades, efeitos, frentes nos três tamanhos e versos, reutilizando `love-card.tsx` da mesa. As artes PNG em `public/games/love-letter` são compartilhadas pela mesa, catálogo, palpites e histórico. Na mesa, frente e verso acompanham as dimensões da carta e preservam a proporção da arte. A edição clássica usa as mesmas frentes com os valores 6, 7 e 8 para Rei, Condessa e Princesa. O catálogo continua restrito à administração e Love Letter permanece exclusivamente no ambiente de desenvolvimento.
