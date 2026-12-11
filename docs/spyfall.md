# Spyfall

O Spyfall está em Desenvolvimento. A sala usa o lobby padrão da Croebet e admite perfis conectados e convidados locais no mesmo aparelho. O modo Clássico vai de 3 a 8 jogadores com um espião. O Expandido vai de 3 a 12 e sorteia dois espiões a partir de 6 jogadores. O host escolhe a duração antes de iniciar.

## Mesa

O início distribui as cartas e deixa o cronômetro pronto. Enquanto o relógio está em jogo, os participantes conversam e perguntam livremente. A mesa mostra a carta do jogador, o relógio, a grade de locais com nome e ilustração, os participantes e o histórico. Clicar em um card descarta ou restaura o local. O navegador salva as marcações por conta, partida e vaga, inclusive para quem sai e volta à mesma partida. Uma nova partida começa com a grade limpa. A carta privada do agente usa a mesma ilustração do local.

A opção de convidar no lobby aceita jogadores por nome, sem criar contas. Aparelhos com vagas locais podem selecionar quem está usando a mesa e revelar ou ocultar a carta correspondente quantas vezes precisarem. A autorização usa a sessão que cadastrou a vaga local. Outra sessão da mesma conta continua podendo consultar a própria carta de perfil.

## Acusações e resultado

Uma acusação abre uma votação de até 20 segundos e congela o relógio principal. A pessoa que acusa já conta como voto Sim. O acusado fica de fora. A maioria absoluta dos demais jogadores ativos aprova a acusação. A votação termina quando a maioria é alcançada, quando fica impossível alcançá-la ou quando o prazo expira. Votos ausentes contam como abstenções. A mesa aguarda 10 segundos após cada votação para abrir outra.

Ao confirmar **Adivinhar local**, o espião revela sua identidade a toda a mesa. O servidor congela o cronômetro e aguarda apenas seu palpite, inclusive após reconexão. O espião pode selecionar qualquer carta do deck, mesmo as riscadas, e enviar sua escolha em **Confirmar palpite**. A revelação fica indisponível durante uma votação de acusação ou abandono coletivo.

Uma acusação aprovada elimina o espião acusado ou, se condenar um civil, encerra a partida com vitória dos espiões. Um palpite incorreto elimina o espião que o fez e um palpite correto dá a vitória aos espiões. Se outro espião continuar ativo, o cronômetro volta ao estado anterior ao palpite. Os civis vencem ao eliminar todos os espiões. Quando o relógio principal chega a zero com espiões ativos, eles vencem. Uma votação pendente é resolvida antes do resultado pelo relógio. O host pode pausar ou retomar o relógio e transferir a sala para outro perfil ativo.

O controle de saída fica na barra superior e abre o mesmo diálogo dos demais jogos. Voltar ao lobby mantém a vaga disponível para retomar a partida. O host administrador pode confirmar o cancelamento de um teste nesse diálogo. O cancelamento encerra a partida atual sem resultado competitivo. Em partidas oficiais, os perfis participantes usam a votação comum de abandono coletivo.

O modal de resultado destaca a equipe vencedora, mostra o nome e a imagem cadastrada do local secreto e lista avatares, papéis e pontos, com os vencedores primeiro. A revelação e a contagem respeitam a preferência por movimento reduzido. Jogar novamente distribui cartas com outro local, mantém o elenco disponível e deixa o cronômetro pronto no mesmo endereço de sala.

## Pontuação e rankings

Cada espião recebe 2 pontos pela vitória por tempo e 4 pela vitória por palpite correto ou condenação de um civil. No Expandido, a vitória vale para os dois espiões, inclusive quem já foi eliminado. Civis vencedores recebem 1 ponto. Um civil vencedor que abriu ao menos uma acusação aprovada contra um espião recebe 2 pontos no total. Derrotas valem 0 e cancelamentos ficam fora das classificações.

O lobby oferece **Pontuação** e **Vitórias** para todo o histórico oficial. Pontuação soma os pontos registrados e Vitórias conta partidas ganhas por qualquer papel. As duas listas usam partidas oficiais finalizadas e válidas e vagas humanas com conta. Convidados locais e participantes de testes veem os pontos no resultado da mesa. Os pontos são registrados com o resultado e independem de Croins.

## Persistência

A seção Locais do Spyfall em Admin → Jogos permite gerenciar nome, imagem e identidades. O catálogo começa vazio. O seletor usa a biblioteca de mídia e a prévia usa o card da mesa. É preciso cadastrar e ativar pelo menos dois locais para iniciar uma partida.

**Exportar JSON** baixa o catálogo completo, incluindo locais inativos. **Importar JSON** aceita uma lista de objetos com `name` e `identities` (lista de funções), além de `imageUrl` e `active` opcionais. Por padrão, o local entra ativo e sem imagem. Arquivos de até 1 MB são validados antes do cadastro. Nomes repetidos são ignorados sem diferenciar maiúsculas e minúsculas. Ao final, o painel lista os locais importados, os ignorados e os erros, como referências a imagens indisponíveis.

Ao iniciar uma partida ou revanche, a API usa os locais ativos. A partida guarda uma cópia dos cards na mesma ordem dos palpites e guarda as identidades sorteadas no estado privado. Edições do catálogo se aplicam às partidas seguintes. Excluir uma imagem pela biblioteca limpa sua referência no catálogo. Cards sem imagem exibem o nome do local.

O [motor](../apps/api/src/modules/games/spyfall/table.ts) usa prazos do servidor e os locks e recibos da infraestrutura de partidas. As projeções públicas e o WebSocket omitem cartas alheias e votos individuais. Sessões com vagas locais consultam cartas específicas por uma rota autenticada, sem cache. O histórico administrativo preserva o resultado e os quadros públicos de cada partida e identifica os convidados locais sem vinculá-los a uma conta. Testes de desenvolvimento ficam nas estatísticas administrativas e não entram no ranking oficial.

A migration incremental `0063_spyfall_table` substitui o contador de consulta pela sessão vinculada à vaga local. As versões antigas deixam de ser jogáveis e suas projeções antigas permanecem no banco. Em implantação protegida pelo procedimento de produção, encerre as salas antigas do Spyfall na versão anterior para que o bloqueio de partidas ativas permita a troca de versão. A migration `0065_clear_spyfall_defaults` atua apenas no catálogo de locais. Partidas, históricos e replays ficam fora da limpeza do catálogo.
