# Jogos sociais

Coup, Dixit, Secret Hitler e [Spyfall](spyfall.md) usam a [base compartilhada de partidas](backend-architecture.md#base-compartilhada-dos-jogos). O modo Desenvolvimento permite salas com convites ou bots, com histórico e replay administrativo. As mesas usam o layout do Flip 7, com jogadores acima do histórico na lateral em telas largas e abaixo do jogo em telas estreitas.

| Jogo | Jogadores | Condição de vitória |
| --- | --- | --- |
| Coup | 2–6 | Conservar a última influência |
| Dixit | 3–6 | Ter o maior placar ao atingir 30 pontos ou esgotar o monte |
| Secret Hitler | 5–10 | Cumprir a condição da facção |
| Spyfall | 3–8 ou 3–12 | Ter o maior placar após cinco investigações |

## Coup

Cada pessoa recebe duas influências. Renda, Ajuda externa e Imposto dão uma, duas e três moedas da mesa. Roubar transfere até duas moedas de outro jogador. Assassinar custa três moedas e, se a ação for concluída, o alvo perde uma influência. Golpe custa sete moedas e é obrigatório a partir de dez. A corte resolve declaração, desafio, bloqueio e desafio do bloqueio em etapas. Um papel comprovado volta ao baralho e é substituído. A ação Trocar conserva o número de influências.

A mesa mantém o guia das sete ações à vista, com ícones, efeitos, custos e possíveis bloqueios. Imposto usa ícone roxo, Roubar usa azul, Trocar usa verde e as demais ações usam a cor neutra. Os ícones ficam com 100% de opacidade quando a ação pode ser acionada e 50% quando está indisponível. O guia também inicia as ações permitidas no turno. A barra mostra o andamento ao lado dos alvos e das respostas quando há espaço. Os botões de desafio e bloqueio exibem um badge com a cor da influência declarada. Em telas estreitas, a barra quebra linha e oferece um atalho para o guia.

Balões acima dos assentos mostram quem declarou a ação, seu alvo quando houver, quem bloqueou e a resposta mais recente de cada jogador. Aceites e desafios indicam se foram à ação ou ao bloqueio. Os balões vêm do estado público e acompanham a jogada pendente ao vivo e no replay. Ao vivo, uma jogada que acaba de ser concluída aparece por até 1,5 segundo, inclusive quando a ação é imediata, como Renda. Abrir a mesa entre jogadas mostra o turno atual com os balões limpos.

O baralho e as influências dos assentos usam cartas de texto provisórias. Os rótulos do guia e as cartas com o papel visível usam as mesmas cores por personagem. O histórico da mesa e do replay mantém as mensagens e os avatares. Quando uma mensagem cita uma influência bloqueada, comprovada ou revelada, o nome do personagem dá lugar à miniatura colorida à direita, com o nome acessível para leitores de tela. Na perda de influência ou na troca, o jogador seleciona a carta diretamente na mão. A projeção pública, usada também no replay, recebe apenas a quantidade de influências ocultas por assento.

## Dixit

O narrador envia uma pista e uma imagem. Os demais enviam imagens e votam na que acreditam ser do narrador. Em três pessoas, cada adversário envia duas imagens. Se parte da mesa acerta, o narrador e quem acertou ganham três pontos. Se todos ou ninguém acertam, os adversários recebem dois. Cada voto numa contribuição adversária rende um ponto a quem a enviou. Após a apuração, a mesa revela a autoria e os votos por imagem. O [baralho de 84 ilustrações](../apps/web/public/games/dixit) acompanha o jogo.

## Secret Hitler

O presidente indica um chanceler elegível. Os vivos votam e a eleição exige maioria absoluta. O presidente descarta uma de três políticas, e o chanceler promulga uma das duas restantes. Três eleições frustradas promulgam a política do topo e suspendem os limites de mandato. A quantidade inicial de participantes determina os papéis e a trilha de poderes.

Liberais vencem com cinco políticas ou com a eliminação de Hitler. Fascistas vencem com seis políticas ou com a eleição de Hitler para chanceler a partir da terceira política fascista. A investigação e as políticas ainda nas mãos dos governantes são privadas. Os votos à eleição aparecem juntos depois do último voto.

Jogo original de Goat, Wolf & Cabbage. A adaptação da Croebet segue a licença CC BY-NC-SA 4.0. [Créditos do original](https://www.secrethitler.com/) · [Licença](https://creativecommons.org/licenses/by-nc-sa/4.0/).
