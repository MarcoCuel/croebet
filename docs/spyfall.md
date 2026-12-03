# Spyfall

Em `/jogos/spyfall`, o modo Desenvolvimento usa salas criadas por administradores, com entrada por convite e bots de teste. A mesa auxiliar para conversa no Discord usa a versão 3. As versões 1 (sinais da estação) e 2 (perguntas registradas) continuam disponíveis para salas existentes e replays. Não há liberação oficial, Croins ou ranking de produção.

| Modo | Jogadores | Espiões |
| --- | --- | --- |
| Clássico | 3–8 | 1 |
| Expandido · aliados (adaptação Croebet) | 3–12 | 1 até 5 jogadores, 2 a partir de 6 |

## Mesa e configurações

A conversa acontece livremente pelo Discord. A versão 3 não registra nem controla perguntas, respostas ou turnos de conversa. Topbar, carteira, lobby, presença, sidebar de jogadores/histórico, Game Action Bar e resultado reutilizam a plataforma. O assento indicado na fase final organiza apenas acusações, não a conversa.

Cada participante vê sua identidade privada e pode escondê-la. Investigadores recebem local e papel opcional; espiões não recebem local. O grid contém os 30 locais do pacote Croebet já existente. Todos podem alternar marcações normal/possível/descartado e marcar suspeitos. Anotações permanecem somente na memória da aba, não são enviadas ao servidor, e reiniciam ao trocar rodada, sala ou observador; recarregar também as limpa. Esconder a identidade oculta o conteúdo na tela, sem revogar o acesso autorizado da própria conta.

O lobby oferece 3/5/8/10/15 minutos, 1/3/5/10 rodadas e papéis opcionais. O padrão é oito minutos, cinco rodadas e Clássico. O limite clássico de oito pessoas e o Expandido existente são preservados. Não existem outros pacotes implementados nem seleção de dois espiões independente do modo.

## Etapas e pontuação

1. O servidor sorteia local, papéis e espiões a cada rodada. O prazo absoluto fica no snapshot; a tela calcula o tempo a partir da referência de horário do servidor. Qualquer participante ativo pode pausar/retomar o relógio. Pausa manual é uma adaptação para a mesa online; acusações e palpites ficam indisponíveis enquanto pausado.
2. Durante o relógio, cada pessoa pode iniciar uma acusação. O acusado não vota; o acusador já concorda com a acusação. Os demais ativos votam simultaneamente. O progresso público mostra quem confirmou, sem publicar escolhas individuais. A resolução só acontece depois de todos os elegíveis responderem e exige unanimidade. Uma acusação pausa automaticamente o relógio; rejeição retoma o tempo preservado.
3. Quando o prazo termina, cada participante ativo recebe uma chance final de acusar ou passar, a partir do distribuidor e em ordem de assento, mesmo se já acusou durante o relógio. Sem condenação ao fim dessa sequência, espiões vencem. Palpites só são permitidos com o relógio correndo, nunca durante pausa, votação ou fase final.
4. O espião seleciona um local e confirma o palpite antes do envio. No Clássico, acerto dá vitória ao espião e erro aos investigadores. Uma acusação unânime contra inocente dá vitória ao espião. Identificação correta encerra a rodada com vitória dos investigadores.
5. Investigadores vencedores recebem um ponto; o autor da acusação correta recebe mais um. Espiões recebem dois pontos se escaparem da fase final ou quatro por acertar local ou condenar inocente. O resultado final compara pontos acumulados e permite empate.

As regras clássicas de acusação, fase final, palpite e pontuação seguem o [manual original de Hobby World/Cryptozoic](https://www.themindcafe.sg/wp-content/uploads/2018/08/Spyfall.pdf). A ordem original de perguntas fica a cargo da conversa, sem controle na interface. Duração e número de rodadas são configuráveis conforme o manual; locais Croebet, pausa manual e ferramentas de anotação são adaptações.

O Expandido preserva a adaptação anterior: os espiões são aliados e conhecem o parceiro. Uma identificação correta ou um palpite errado retira apenas aquele espião; a investigação continua enquanto houver outro ativo. A unanimidade considera todos os ativos exceto o acusado. Qualquer acerto ou condenação de inocente dá vitória à dupla, inclusive ao parceiro já retirado; a fuga de um também beneficia ambos. Não corresponde às regras oficiais de Spyfall 2, em que os espiões competem. Bots apenas simulam acusações, votos e palpites para testes; não simulam a conversa.

## Servidor e replay

O [motor da mesa auxiliar](../apps/api/src/modules/games/social/spyfall.ts) e o [driver compartilhado](../apps/api/src/modules/games/social/driver.ts) usam autorização de vaga, locks, recibos, persistência e transporte comuns. A API decide expiração e transições; desconectar conserva a vaga. Abandonar transfere o controle ao bot e revoga o acesso privado do antigo controlador. Votações não expiram automaticamente: participantes desconectados podem reconectar ou abandonar; não há voto presumido.

HTTP e Socket.IO devolvem somente a projeção autorizada. Replays recebem a projeção de espectador: sem identidade privada, ações legais ou votos individuais. Local e espiões aparecem após resolução; quando um espião é retirado no Expandido, apenas sua própria identidade é revelada. Ações persistidas nos eventos são sanitizadas como `step`; recibos confirmam o comando. Votos concorrentes são vinculados à rodada e à acusação e revalidados sob lock, recusando duplicação ou votos atrasados de outra votação.

Não há alteração de schema SQL ou de dados existentes. O registro mantém os três motores por versão persistida; a implantação exige os checks de [validação](backend-architecture.md#validação) e a validação de partidas abertas já prevista pela plataforma. A recuperação operacional usa os backups e procedimentos existentes, sem consolidar migrations nem converter snapshots antigos.
