# Spyfall

Em `/jogos/spyfall`, o modo Desenvolvimento usa salas criadas por administradores, com entrada por convite e opção de testar com bots. A investigação é a versão 2. A versão 1, de sinais da estação, continua disponível para as salas já abertas e seus replays.

| Modo | Jogadores | Espiões |
| --- | --- | --- |
| Clássico | 3–8 | 1 |
| Expandido | 3–12 | 1 até 5 jogadores, 2 a partir de 6 |

## Etapas e pontuação

1. O servidor sorteia um dos 30 locais e os espiões. Os demais recebem o local e uma profissão. No Expandido, os dois espiões conhecem a identidade um do outro e tentam descobrir o local.
2. O distribuidor inicia a sequência de perguntas. Quem responde escolhe a próxima pessoa e não pode devolver a pergunta a quem acabou de perguntar. A rodada tem oito minutos. Perguntas e respostas entram no histórico.
3. Durante o relógio, cada pessoa pode iniciar uma acusação. O acusado se abstém e a decisão exige unanimidade entre os demais ativos. Uma acusação pausa o relógio. Se o prazo terminar, os jogadores ativos recebem uma chance final de acusar ou passar, em ordem de assento.
4. Espiões ativos podem palpitar durante as perguntas ou respostas. Um palpite certo encerra a rodada com vitória dos espiões. Uma identificação correta ou um palpite errado retira aquele espião da rodada. Quando ainda resta um espião, a investigação continua. Uma acusação unânime contra um inocente dá a vitória aos espiões.
5. Se todos os espiões saírem da rodada, cada investigador recebe um ponto e cada acusação correta vale um ponto extra para seu autor. Cada espião recebe dois pontos se algum deles escapar ou quatro se um acertar o local ou um inocente for condenado. Após cinco rodadas, vence quem somar mais pontos, com vitória compartilhada em caso de empate.

## Servidor e replay

O [motor da investigação](../apps/api/src/modules/games/social/spyfall.ts) guarda o prazo no snapshot. A API decide quando o tempo acaba e retoma o relógio depois de uma votação sem condenação. Desconectar conserva a vaga. Abandonar transfere a vaga para um bot e revoga o acesso privado do antigo controlador.

HTTP e Socket.IO devolvem a projeção da vaga autenticada. Os replays recebem a projeção de espectador, com local e espiões revelados somente após a resolução da rodada ou quando a própria ação torna pública a identidade de um espião. Recibos confirmam o comando e os eventos persistem a projeção pública. Os contratos da versão 1 continuam protegendo os sinais e votos de salas antigas.
