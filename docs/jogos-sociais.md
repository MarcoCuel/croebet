# Jogos sociais

Coup, Dixit, Secret Hitler e [Spyfall](spyfall.md) usam a [base compartilhada de partidas](backend-architecture.md#base-compartilhada-dos-jogos). O modo Desenvolvimento permite salas com convites ou bots, com histórico e replay administrativo. As mesas usam o layout do Flip 7, com jogadores acima do histórico na lateral em telas largas e abaixo do jogo em telas estreitas.

| Jogo | Jogadores | Condição de vitória |
| --- | --- | --- |
| Coup | 2–6 | Conservar a última influência |
| Dixit | 3–6 | Ter o maior placar ao atingir 30 pontos ou esgotar o monte |
| Secret Hitler | 5–10 | Cumprir a condição da facção |
| Spyfall | 3–8 ou 3–12 | Ter o maior placar após cinco investigações |

## Coup

Cada pessoa recebe duas influências. Renda, Ajuda externa e Imposto dão uma, duas e três moedas da mesa. Roubar transfere até duas moedas de outro jogador, inclusive quando o alvo perde sua última influência ao perder o desafio ao bloqueio. Assassinar custa três moedas e, se a ação for concluída, o alvo perde uma influência. O custo é devolvido quando um desafio derruba a declaração de Assassino e continua pago quando o bloqueio da Condessa prevalece. Golpe custa sete moedas e é obrigatório a partir de dez. Ao responder a Roubar ou Assassinar, o alvo pode aceitar a ação, desafiá-la ou declarar o bloqueio aplicável na mesma barra. Capitão e Embaixador bloqueiam Roubar, e Condessa bloqueia Assassinar. As declarações de bloqueio podem ser blefes. A corte termina os desafios à ação antes de abrir os desafios ao bloqueio. Se o alvo perder um desafio à ação e ainda tiver influência, pode declarar o bloqueio depois de revelar a carta. Quem recebe um desafio à ação ou ao bloqueio escolhe perder uma influência ou comprovar o papel declarado, se o tiver. Ao comprovar, devolve a carta revelada, embaralha e compra uma substituta, que pode ter o mesmo papel. Nesse caso, quem desafiou escolhe uma influência para perder. Se a pessoa desafiada escolher perder uma influência, a declaração que ela fez é anulada. A ação Trocar conserva o número de influências.

Em cada janela de reação, os jogadores elegíveis podem responder simultaneamente. Cada aceite retira apenas quem respondeu, e a janela fecha assim que todos tiverem respondido ou o servidor confirmar um desafio. Um bloqueio de Ajuda externa encerra a janela da ação e abre a de desafio ao bloqueio. O prazo compartilhado de 15 segundos persiste ao reconectar. Ao expirar, o servidor registra o aceite de quem ficou em silêncio. Um bloqueio declarado abre sua própria janela de desafio. Comprovar, revelar ou trocar cartas continua dependendo da escolha do jogador.

A mesa tem formato de pílula, com os adversários distribuídos pelo topo e pelas laterais conforme a lotação. A mão local fica acima da barra de ações. O baralho e as moedas do tesouro ficam no centro, e cada jogador tem uma pilha de moedas ao lado das cartas. Ganhos, pagamentos, devoluções e roubos animam o deslocamento das moedas conforme os saldos confirmados. Cada assento mostra avatar e nome à esquerda e o ícone e a quantidade de moedas à direita, acima das cartas. A mesa mantém o guia das sete ações à vista, com ícones, efeitos, custos e possíveis bloqueios. Imposto usa ícone roxo, Roubar usa azul, Trocar usa verde e as demais ações usam a cor neutra. Os ícones ficam com 100% de opacidade quando a ação pode ser acionada e 50% quando está indisponível. O guia também inicia as ações permitidas no turno. Roubar, Assassinar e Golpe são enviados diretamente quando há um único alvo elegível e abrem a seleção quando há mais. A barra mostra o andamento ao lado dos alvos e das respostas quando há espaço. Os botões de desafio e bloqueio exibem um badge com a cor da influência declarada. Em telas estreitas, a barra quebra linha e oferece um atalho para o guia.

Balões acima dos assentos mostram quem declarou a ação, seu alvo quando houver, quem bloqueou e a resposta mais recente de cada jogador. Aceites e desafios indicam se foram à ação ou ao bloqueio. Os balões vêm do estado público e acompanham a jogada pendente ao vivo e no replay. Ao vivo, uma jogada que acaba de ser concluída aparece por até 1,5 segundo, inclusive quando a ação é imediata, como Renda. Abrir a mesa entre jogadas mostra o turno atual com os balões limpos.

O baralho e as influências usam as artes em `apps/web/public/games/coup`. A mesa gira a carta comprovada, devolve-a ao baralho e anima a compra da substituta. Também anima a revelação de uma influência perdida e as compras de Trocar. As animações acompanham avanços consecutivos ao vivo e no replay, respeitam a preferência por movimento reduzido e exibem apenas o verso das compras dos adversários. O histórico mantém mensagens e avatares e usa miniaturas coloridas nas linhas sobre influências, com nomes acessíveis para leitores de tela. Ao responder a um desafio, a barra oferece os botões “Comprovar com” e “Perder” com o papel da influência. A mão fica apenas para consulta nessa etapa. Depois de perder um desafio, ao receber um golpe ou ao trocar, o jogador seleciona a carta diretamente na mão. A projeção pública mantém ocultos os papéis das cartas compradas e a posição da carta substituída na mão.

## Dixit

O narrador envia uma pista e uma imagem. Os demais enviam imagens e votam na que acreditam ser do narrador. Em três pessoas, cada adversário envia duas imagens. Se parte da mesa acerta, o narrador e quem acertou ganham três pontos. Se todos ou ninguém acertam, os adversários recebem dois. Cada voto numa contribuição adversária rende um ponto a quem a enviou. Após a apuração, a mesa revela a autoria e os votos por imagem. O [baralho de 84 ilustrações](../apps/web/public/games/dixit) acompanha o jogo.

## Secret Hitler

O presidente indica um chanceler elegível. Os vivos votam e a eleição exige maioria absoluta. O presidente descarta uma de três políticas, e o chanceler promulga uma das duas restantes. Três eleições frustradas promulgam a política do topo e suspendem os limites de mandato. A quantidade inicial de participantes determina os papéis e a trilha de poderes.

Liberais vencem com cinco políticas ou com a eliminação de Hitler. Fascistas vencem com seis políticas ou com a eleição de Hitler para chanceler a partir da terceira política fascista. A investigação e as políticas ainda nas mãos dos governantes são privadas. Os votos à eleição aparecem juntos depois do último voto.

Jogo original de Goat, Wolf & Cabbage. A adaptação da Croebet segue a licença CC BY-NC-SA 4.0. [Créditos do original](https://www.secrethitler.com/) · [Licença](https://creativecommons.org/licenses/by-nc-sa/4.0/).
