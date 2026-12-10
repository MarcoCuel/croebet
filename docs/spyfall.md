# Spyfall

O Spyfall está em Desenvolvimento. A sala usa o lobby padrão da Croebet e admite perfis conectados e convidados locais no mesmo aparelho. O modo Clássico vai de 3 a 8 jogadores com um espião. O Expandido vai de 3 a 12 e sorteia dois espiões a partir de 6 jogadores. O host escolhe a duração antes de iniciar.

## Mesa

O início distribui as cartas e deixa o cronômetro pronto. Enquanto o relógio está em jogo, os participantes conversam e perguntam livremente. A mesa mostra a carta do jogador, o relógio, a grade ilustrada de locais possíveis, os participantes e o histórico. Clicar em um card descarta ou restaura o local. As marcações ficam na aba, separadas por vaga, e são limpas em uma nova partida. A carta privada do agente usa a mesma ilustração do local.

A opção de convidar no lobby aceita jogadores por nome, sem criar contas. Aparelhos com vagas locais podem selecionar quem está usando a mesa e revelar ou ocultar a carta correspondente quantas vezes precisarem. A autorização usa a sessão que cadastrou a vaga local. Outra sessão da mesma conta continua podendo consultar a própria carta de perfil.

## Acusações e resultado

Uma acusação abre uma votação de até 20 segundos e congela o relógio principal. A pessoa que acusa já conta como voto Sim. O acusado fica de fora. A maioria absoluta dos demais jogadores ativos aprova a acusação. A votação termina quando a maioria é alcançada, quando fica impossível alcançá-la ou quando o prazo expira. Votos ausentes contam como abstenções. A mesa aguarda 10 segundos após cada votação para abrir outra.

Uma acusação aprovada elimina o espião acusado. Um palpite incorreto elimina o espião que o fez e um palpite correto dá a vitória aos espiões. Os agentes vencem ao eliminar todos os espiões. Quando o relógio principal chega a zero com espiões ativos, eles vencem. Uma votação pendente é resolvida antes do resultado pelo relógio. O host pode pausar ou retomar o relógio, transferir a sala para outro perfil ativo e cancelar uma partida sem resultado competitivo.

O resultado revela o local, as identidades e o motivo do encerramento. Jogar novamente distribui cartas com outro local, mantém o elenco disponível e deixa o cronômetro pronto no mesmo endereço de sala.

## Persistência

A seção Locais do Spyfall em Admin → Jogos permite gerenciar nome, categoria, ícone Lucide, imagem e identidades. O seletor usa a biblioteca de mídia e a prévia usa o card da mesa. A migration `0064_spyfall_locations` cadastra os 30 locais originais com suas identidades e ilustrações padrão. O catálogo precisa manter pelo menos dois locais ativos.

Ao iniciar uma partida ou revanche, a API usa os locais ativos. A partida guarda uma cópia dos cards na mesma ordem dos palpites e guarda as identidades sorteadas no estado privado. Edições do catálogo se aplicam às partidas seguintes. Partidas da versão 5 que antecedem o catálogo continuam usando a ordem original. Excluir uma imagem pela biblioteca limpa sua referência no catálogo. Cards sem imagem exibem o nome, a categoria e o ícone.

O [motor](../apps/api/src/modules/games/spyfall/table.ts) usa prazos do servidor e os locks e recibos da infraestrutura de partidas. As projeções públicas e o WebSocket omitem cartas alheias e votos individuais. Sessões com vagas locais consultam cartas específicas por uma rota autenticada, sem cache. O histórico administrativo preserva o resultado e os quadros públicos de cada partida e identifica os convidados locais sem vinculá-los a uma conta. Testes de desenvolvimento ficam nas estatísticas administrativas e não entram no ranking oficial.

A migration incremental `0063_spyfall_table` substitui o contador de consulta pela sessão vinculada à vaga local. As versões antigas deixam de ser jogáveis e suas projeções antigas permanecem no banco. Em implantação protegida pelo procedimento de produção, encerre as salas antigas do Spyfall na versão anterior para que o bloqueio de partidas ativas permita a troca de versão.
