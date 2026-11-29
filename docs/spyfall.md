# Spyfall

No Croebet, Spyfall é jogado em `/jogos/spyfall`. O lobby usa o modo Desenvolvimento, com criação por administrador e entrada por convite. Partidas e pontuações ficam no histórico de desenvolvimento.

| Modo | Jogadores | Infiltrados |
| --- | --- | --- |
| Clássico | 3–8 | 1 |
| Expandido | 3–12 | 1 com até 5 pessoas, 2 a partir de 6 |

## Etapas e pontuação

1. O servidor sorteia as vagas dos infiltrados e gera o protocolo da estação. O protocolo indica dois sinais válidos para cada uma das três transmissões. Cada jogador recebe seu papel. A equipe da estação recebe também o protocolo. Os infiltrados jogam pela mesma pontuação e recebem papéis individuais.
2. Em cada transmissão, todos podem enviar em paralelo um sinal que ainda não usaram. Cada envio é definitivo. Quando todos enviam ou o prazo acaba, a mesa revela os sinais enviados. Se houver pelo menos tantos sinais válidos quanto vagas na equipe da estação, ela ganha 1 ponto. Caso contrário, os infiltrados ganham 1 ponto. Uma vaga ausente contribui com zero sinais válidos.
3. Após a terceira transmissão, cada vaga pode votar em outra pessoa ou se abster. Votos individuais permanecem secretos. Ao fim, a mesa revela o total de votos de cada vaga. A votação detém os mais votados, até o número de infiltrados. Um grupo empatado que ultrapassaria o limite fica inteiro em liberdade. Ausências equivalem à abstenção.
4. Se a votação detiver todos os infiltrados, a estação ganha mais 2 pontos. Caso algum escape, os infiltrados ganham esses 2 pontos. A equipe que somar pelo menos 3 dos 5 pontos vence. O placar individual registra a pontuação da equipe de cada pessoa.

## Servidor e reconexão

O lobby configura um prazo de 30, 60 ou 90 segundos para cada etapa. O prazo persistido continua durante desconexões e reinícios. Abandono voluntário transfere a vaga ao bot e revoga seu acesso ao papel e ao protocolo. Em salas somente com bots, o administrador avança pelo controle de testes.

O [driver](../apps/api/src/modules/games/spyfall/driver.ts) usa a projeção autenticada da vaga para HTTP e Socket.IO. A projeção de espectador, usada também pelo replay, contém as confirmações da etapa, os sinais das transmissões encerradas e o placar depois da apuração. Os eventos usam marcadores de progresso. Recibos confirmam o comando e a reconexão recupera a projeção atual da vaga.

## Referências técnicas

- [adrianocola/spyfall](https://github.com/adrianocola/spyfall) usa o cliente React e serviços Firebase para estado e sincronização das salas.
- [tannerkrewson/spyfall](https://github.com/tannerkrewson/spyfall/blob/main/game/Game.js) concentra transições, reconexão e projeção por destinatário no módulo do jogo.
- [AidenCarrera/spyfall-clone](https://github.com/AidenCarrera/spyfall-clone/blob/main/src/lib/store.ts) mantém a atribuição de vários papéis e os dados do cronômetro no estado da sala.
