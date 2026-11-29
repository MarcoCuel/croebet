import type { SpyfallLocation, SpyfallOptions } from "@croebet/shared";

type Location = SpyfallLocation & { roles: readonly string[] };
type Entry = [string, string, SpyfallLocation["scene"], readonly string[]];

const classic: Entry[] = [
  ["radio-comunitaria","Rádio comunitária","stage",["Locutor","Operadora de áudio","Repórter","Produtor","Convidada","Técnico da antena","Ouvinte premiado"]],
  ["estufa-orquideas","Estufa de orquídeas","nature",["Jardineira","Paisagista","Apicultora","Visitante","Botânica","Fornecedor","Estagiário"]],
  ["cinema-de-rua","Cinema de rua","stage",["Projecionista","Pipoqueira","Bilheteiro","Crítica","Gerente","Lanterninha","Espectador"]],
  ["armazem-do-cafe","Armazém de café","workshop",["Provadora","Torrefador","Classificadora","Cooperado","Estoquista","Motorista","Compradora"]],
  ["ilha-dos-farois","Ilha dos faróis","journey",["Faroleiro","Cartógrafa","Marinheira","Meteorologista","Barqueiro","Técnica de manutenção","Pesquisador"]],
  ["feira-da-madrugada","Feira da madrugada","night",["Feirante","Carregadora","Cozinheiro","Produtora rural","Comprador","Fiscal","Entregadora"]],
  ["gruta-das-aguas","Gruta das águas","nature",["Guia","Espeleóloga","Geóloga","Visitante","Resgatista","Biólogo","Fotógrafa"]],
  ["oficina-de-neon","Oficina de neon","workshop",["Vidraceira","Eletricista","Letrista","Designer","Soldador","Aprendiz","Cliente"]],
  ["estacao-da-serra","Estação da serra","journey",["Maquinista","Despachante","Guarda-freio","Passageira","Guia turística","Bilheteira","Mecânico"]],
  ["festival-de-inverno","Festival de inverno","stage",["Violonista","Curadora","Responsável pela bilheteria","Iluminador","Apresentadora","Ator","Voluntária"]],
  ["tipografia","Tipografia","workshop",["Compositor gráfico","Revisora","Editora","Gravadora","Operador da prensa","Encadernador","Ilustradora"]],
  ["cafe-dos-tabuleiros","Café dos tabuleiros","city",["Barista","Mediador de jogos","Garçonete","Campeão","Balconista","Freguesa","Dona"]],
  ["telhado-urbano","Horta no telhado","city",["Arquiteta","Agrônomo","Vizinha","Horticultora","Síndica","Técnico de irrigação","Compostador"]],
  ["galpao-de-carnaval","Galpão de carnaval","stage",["Carnavalesca","Costureiro","Escultora","Porta-bandeira","Mestre de bateria","Pintora","Vizinho"]],
  ["viveiro-de-araras","Viveiro de araras","nature",["Veterinária","Tratador","Bióloga","Educador ambiental","Visitante","Pesquisadora","Guarda"]],
  ["usina-das-mares","Usina das marés","journey",["Oceanógrafa","Técnico de turbinas","Operadora","Engenheiro","Mergulhador","Inspetora","Analista"]],
  ["atelier-de-ceramica","Ateliê de cerâmica","workshop",["Ceramista","Esmaltadora","Escultor","Aprendiz","Fotógrafa","Modelador","Compradora"]],
  ["observatorio-movel","Observatório móvel","night",["Astrônoma","Condutor","Técnica óptica","Operador de rádio","Professora","Estudante","Fotógrafo"]],
  ["parque-de-esculturas","Parque de esculturas","nature",["Escultora","Curadora","Vigilante","Restaurador","Guia","Jardineiro","Colecionadora"]],
  ["cozinha-de-competicao","Cozinha de competição","stage",["Cozinheira","Jurada","Apresentador","Sommelier","Assistente","Confeiteira","Operador de câmera"]],
  ["conservatorio","Conservatório","city",["Regente","Pianista","Violoncelista","Copista","Professora","Zelador","Coralista"]],
  ["bombeiros-voluntarios","Quartel de voluntários","city",["Socorrista","Condutora","Operador de rádio","Bombeira","Instrutor","Inspecionadora","Voluntário"]],
  ["ponte-pedagiada","Ponte pedagiada","journey",["Agente de trânsito","Cobradora","Motociclista","Engenheira","Operador de guincho","Inspetor","Ciclista"]],
  ["barragem-no-vale","Barragem no vale","nature",["Hidróloga","Operador de comporta","Engenheira","Barqueira","Técnico elétrico","Fiscal de pesca","Vigia"]],
  ["prova-de-montanha","Prova de montanha","journey",["Corredora","Cronometrista","Socorrista","Organizador","Batedor","Voluntária","Fotógrafo"]],
  ["entrega-noturna","Central de entregas noturnas","night",["Ciclista","Despachante","Recepcionista","Operadora de rotas","Estoquista","Cliente","Conferente"]],
  ["sebo-de-quadrinhos","Sebo de quadrinhos","city",["Colecionadora","Livreiro","Restauradora","Leitor","Quadrinista","Comprador","Consultora"]],
  ["estudio-de-dublagem","Estúdio de dublagem","stage",["Dubladora","Diretor de voz","Engenheira de som","Tradutor","Editora","Figurante","Produtora"]],
  ["oficina-de-pipas","Oficina de pipas","workshop",["Artesã","Pintor","Instrutora","Comprador","Competidora","Aprendiz","Montador"]],
  ["vigilia-na-praca","Vigília na praça","night",["Moradora","Vigia","Jornalista","Músico","Ambulante","Organizadora","Fotógrafo"]],
];

const expanded: Entry[] = [
  ["estacao-de-pesquisa-polar","Estação de pesquisa polar","nature",["Glacióloga","Piloto","Técnico de rádio","Geofísica","Cozinheiro","Operadora de trenó","Médica","Biólogo","Engenheira","Responsável por suprimentos"]],
  ["mercado-flutuante","Mercado flutuante","journey",["Barqueira","Vendedor de frutas","Pescadora","Cozinheiro","Freguesa","Construtor de barcos","Despachante","Guia","Fiscal","Musicista"]],
  ["cenografia-virtual","Estúdio de cenografia virtual","stage",["Diretora","Operador de painéis","Artista 3D","Focadora","Eletricista","Produtor","Contrarregra","Figurinista","Ator","Colorista"]],
  ["cidade-em-miniatura","Cidade em miniatura","workshop",["Maquetista","Escultora","Urbanista","Eletricista","Guia","Tapeceira","Montador","Pintora","Operador da mini-ferrovia","Visitante"]],
  ["bosque-dos-vagalumes","Bosque dos vagalumes","night",["Entomóloga","Fotógrafo","Guia noturna","Guarda-parque","Pesquisador","Vizinha","Visitante","Educadora","Monitora","Agente ambiental"]],
  ["torre-de-controle","Torre de controle","journey",["Controladora","Supervisora","Inspetor","Meteorologista","Técnico de radar","Observadora","Instrutor","Engenheira","Operador de rádio","Coordenador"]],
  ["arquivo-subterraneo","Arquivo subterrâneo","city",["Arquivista","Restaurador","Historiadora","Vigia","Pesquisador","Digitalizadora","Conservadora","Auxiliar de acervo","Bibliotecária","Curador"]],
  ["laboratorio-de-perfumes","Laboratório de perfumes","workshop",["Perfumista","Botânica","Química","Comprador","Avaliadora","Destilador","Formuladora","Técnica de frascos","Pesquisador","Aprendiz"]],
  ["corrida-de-carroca","Corrida de carrinhos de rolimã","journey",["Piloto","Cronometrista","Fiscal","Repórter","Carpinteira","Locutor","Agente de trânsito","Voluntário","Paramédica","Torcedora"]],
  ["oficina-de-automatos","Oficina de autômatos","workshop",["Relojoeira","Marceneiro","Técnica de motores","Engenheiro","Gravadora","Restaurador","Curadora","Aprendiz","Cliente","Modelista"]],
  ["arquivo-do-radio","Mediateca de rádios de época","city",["Curadora","Radioamador","Restauradora","Pesquisadora","Professora","Audiodescritor","Técnico de arquivo","Visitante","Agente de patrimônio","Operador de bobinas"]],
  ["cinema-ao-ar-livre","Cinema ao ar livre","night",["Projecionista","Distribuidora","Vendedor de pipoca","Porteira","Programador","Apresentadora","Técnica de som","Espectador","Mediadora","Figurinista"]],
  ["estufa-no-deserto","Estufa no deserto","nature",["Agrônoma","Climatologista","Técnico solar","Coletora de sementes","Irrigador","Mecânica","Botânico","Pesquisadora","Jardineiro","Construtora"]],
  ["arena-de-drone","Arena de drones","stage",["Pilota","Juiz","Locutora","Reparador","Técnica de sinal","Cronometrista","Engenheira","Segurança","Organizadora","Torcedor"]],
  ["nevoeiro-no-porto","Porto no nevoeiro","night",["Prático do porto","Estivador","Capitã","Calafate","Operadora do farol","Despachante","Aduaneira","Guindasteiro","Pesquisadora","Mergulhadora"]],
  ["biblioteca-itinerante","Biblioteca itinerante","journey",["Motorista","Bibliotecária","Contador de histórias","Estudante","Professora","Ilustrador","Voluntária","Arquivista","Mediador","Leitora"]],
  ["balcao-de-achados","Balcão de achados e perdidos","city",["Atendente","Segurança","Passageira","Vistoriador","Operadora de caixa","Limpadora","Fotógrafa de inventário","Supervisor","Oficial de entregas","Cliente"]],
  ["festival-de-marionetes","Festival de marionetes","stage",["Manipuladora","Entalhador","Costureira","Trilheira sonora","Dramaturga","Iluminadora","Cenógrafo","Produtora","Apresentador","Crítica"]],
  ["estacao-de-monitoramento","Estação de monitoramento de rios","nature",["Hidróloga","Operadora de sensores","Pescadora","Meteorologista","Ecólogo","Química","Técnico de campo","Analista","Bióloga","Guarda"]],
  ["barbearia-24-horas","Barbearia 24 horas","night",["Barbeira","Cliente","Recepcionista","Fornecedor","Aprendiz","Vigia","Motorista de aplicativo","Entregador","Caixa","Gerente"]],
];

function pack(entries: Entry[]): Location[] {
  return entries.map(([id, name, scene, roles]) => ({ id, name, scene, roles }));
}

export const locations = { spyfall1: pack(classic), spyfall2: pack(expanded) } satisfies Record<SpyfallOptions["mode"], Location[]>;

export function locationCard({ id, name, scene }: Location): SpyfallLocation {
  return { id, name, scene };
}

const combined = [...locations.spyfall1, ...locations.spyfall2];

export function locationPack(options: SpyfallOptions): readonly Location[] {
  if (options.pack === "combined") return combined;
  return options.pack === "classic" ? locations.spyfall1 : locations[options.mode];
}
