# Spyfall

Jogo de dedução social de Alexander Ushan, disponível no Croebet em modo Desenvolvimento. O administrador cria uma sala e convida os participantes. Os pontos pertencem à partida.

## Edições

| | Clássico | Expandido |
| --- | --- | --- |
| Jogadores | 3 a 8 | 3 a 12 |
| Espiões | 1 | 1 ou 2. Na configuração automática, 2 a partir de 9 pessoas. Com 12 são sempre 2. |
| Tempo recomendado | 8 minutos | 6, 7, 8, 9 ou 10 minutos para grupos de 3–4, 5–6, 7–8, 9–10 ou 11–12, respectivamente. |
| Próxima distribuição | Espião da rodada anterior | Assento seguinte, em ordem circular |
| Votação após o tempo | Cada jogador indica um suspeito ou passa. Pode repetir um suspeito. | Votação sobre cada assento, a partir do distribuidor. |
| Votos favoráveis necessários | Todos os demais jogadores | Todos os demais com um espião. Com dois, total de jogadores menos dois. |

O host escolhe o número de rodadas, a duração, se todos interpretam os papéis e o baralho. O padrão são cinco rodadas. Os dois baralhos de locais do Croebet podem ser misturados no Clássico. No Expandido, é possível usar os locais clássicos com duas cópias dos papéis. Um lugar usado sai do sorteio até o fim da partida. Espiões rivais desconhecem o parceiro até os palpites. A variante Velhos conhecidos mostra a identidade do parceiro somente na carta de cada espião.

## Rodada e pontuação

1. O servidor sorteia o local e as cartas. Quem distribui abre as perguntas. Quem responde escolhe outra pessoa para perguntar, respeitando o bloqueio ao último interlocutor.
2. Durante a conversa, cada pessoa pode interromper uma vez para acusar. O acusador registra um voto favorável e o suspeito fica excluído da votação. Se não houver votos suficientes, o relógio da conversa retoma com o tempo que restava e a pergunta pendente é preservada.
3. Quando o relógio chega a zero, o grupo tem 30 segundos para discutir antes de votar. Cada indicação, votação ou palpite tem 45 segundos. Voto ausente não conta a favor, indicação ausente passa a vez e palpite ausente conta como erro. Uma condenação encerra a rodada. Sem condenações após toda a votação final, a vitória é dos espiões.
4. Um espião pode se revelar e palpitar enquanto o relógio da conversa corre. Com dois, o segundo vê a primeira resposta e dá o próprio palpite. Qualquer acerto dá a vitória aos espiões. Se ambos errarem, os civis vencem.
5. O placar é acumulado durante a partida. A rodada seguinte começa 15 segundos após a divulgação do resultado. Em caso de empate na pontuação máxima, todos os empatados vencem a partida.

| Resultado | Pontuação |
| --- | --- |
| Ninguém é condenado | 2 por espião |
| Um civil é condenado | 4 por espião |
| Palpite correto | 2 por espião e 2 extras para cada um que acertou |
| Palpites errados | 1 por civil |
| Um espião é condenado | 1 por civil. No Clássico, mais 1 para o autor da acusação que levou à condenação. No Expandido, mais 1 para a primeira pessoa que acusou aquele espião, mesmo que a primeira votação tenha falhado. O segundo espião pontua como civil, exceto em acusação antecipada na variante Velhos conhecidos. |

## Privacidade e referências

O relógio e os papéis ficam no snapshot privado em PostgreSQL. HTTP e Socket.IO usam a mesma projeção por vaga, também na reconexão. A carta mostra apenas o papel da própria vaga. O resultado reservado aos participantes revela local, espiões e palpites ao encerrar a rodada. Em salas compostas só por bots, os controles de teste avançam as fases sem esperar o relógio de uma mesa com jogadores. A projeção de espectador e os frames arquivados têm o placar e as ações públicas, com carta, palpites e revelações privadas removidos. O motor registra os palpites como passos genéricos no histórico público.

O jogo de mesa é creditado a Alexander Ushan. Os manuais de [Spyfall](https://cryptozoic.com/products/spyfall-game) e [Spyfall 2](https://hobbyworldint.com/wp-content/uploads/2019/12/SPYFALL2_rules_ENG_curves.pdf) são as referências das regras. Os locais, cartas e ilustrações desta versão foram produzidos para o Croebet.

| Projeto revisado | O que faz | Licença e uso |
| --- | --- | --- |
| [Adriano Cola](https://github.com/adrianocola/spyfall) | Distribui papéis no cliente do anfitrião, admite locais personalizados e usa Firebase para compartilhar cartas e relógio. | MIT. Referência de mecânica. |
| [Tanner Krewson](https://github.com/tannerkrewson/spyfall) | Usa a partida da Rocketcrab, sorteia papéis, distribui visões por jogador e mantém um cronômetro. A votação e a pontuação ficam a cargo do grupo. | MIT. O motor do Croebet adapta a distribuição de papéis do arquivo `game/Game.js`. |
| [Aiden Carrera](https://github.com/AidenCarrera/spyfall-clone) | Mantém salas de uma rodada em Redis, autentica a vaga por token e omite o local na resposta para espiões. | README declara MIT. Referência de reconexão e de projeção por jogador. |

O [aviso MIT da distribuição adaptada](../apps/api/src/modules/games/spyfall/LICENSE.tannerkrewson.txt) acompanha o código.
