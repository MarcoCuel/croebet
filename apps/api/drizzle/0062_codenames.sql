CREATE TABLE "codenames_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"minimum_votes" integer DEFAULT 5 NOT NULL,
	"approval_percent" integer DEFAULT 70 NOT NULL,
	CONSTRAINT "codenames_settings_bounds" CHECK ("codenames_settings"."id" = 1 and "codenames_settings"."minimum_votes" between 1 and 10000 and "codenames_settings"."approval_percent" between 50 and 100)
);
--> statement-breakpoint
CREATE TABLE "codenames_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid,
	"word_id" uuid,
	"word" text NOT NULL,
	"normalized" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "codenames_suggestion_status" CHECK ("codenames_suggestions"."status" in ('pending','approved','rejected','moderated')),
	CONSTRAINT "codenames_suggestion_kind" CHECK (("codenames_suggestions"."kind" = 'add' and "codenames_suggestions"."word_id" is null) or ("codenames_suggestions"."kind" = 'remove' and "codenames_suggestions"."word_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "codenames_votes" (
	"suggestion_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"vote" integer NOT NULL,
	CONSTRAINT "codenames_votes_suggestion_id_user_id_pk" PRIMARY KEY("suggestion_id","user_id"),
	CONSTRAINT "codenames_vote_value" CHECK ("codenames_votes"."vote" in (-1,1))
);
--> statement-breakpoint
CREATE TABLE "codenames_words" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"word" text NOT NULL,
	"normalized" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "codenames_words_normalized_unique" UNIQUE("normalized"),
	CONSTRAINT "codenames_word_length" CHECK (char_length("codenames_words"."word") between 2 and 28)
);
--> statement-breakpoint
ALTER TABLE "game_matches" ADD COLUMN "continuous_room_id" uuid;--> statement-breakpoint
ALTER TABLE "codenames_suggestions" ADD CONSTRAINT "codenames_suggestions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_suggestions" ADD CONSTRAINT "codenames_suggestions_word_id_codenames_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."codenames_words"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_votes" ADD CONSTRAINT "codenames_votes_suggestion_id_codenames_suggestions_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."codenames_suggestions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_votes" ADD CONSTRAINT "codenames_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "codenames_suggestion_time" ON "codenames_suggestions" USING btree ("created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "codenames_pending_word" ON "codenames_suggestions" USING btree ("normalized") WHERE "codenames_suggestions"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "game_matches" ADD CONSTRAINT "match_continuous_room_fk" FOREIGN KEY ("continuous_room_id") REFERENCES "public"."game_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_continuous_history" ON "game_matches" USING btree ("continuous_room_id","created_at") WHERE "game_matches"."continuous_room_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "match_continuous_playing" ON "game_matches" USING btree ("continuous_room_id") WHERE "game_matches"."continuous_room_id" is not null and "game_matches"."status" = 'playing';--> statement-breakpoint
ALTER TABLE "game_matches" ADD CONSTRAINT "match_continuous_board" CHECK ("game_matches"."continuous_room_id" is null or ("game_matches"."id" <> "game_matches"."continuous_room_id" and "game_matches"."status" <> 'lobby' and "game_matches"."entry_amount" = 0 and "game_matches"."bots" = 0 and not "game_matches"."only_bots"));
--> statement-breakpoint
UPDATE games AS placeholder
SET module_id='codenames',name='Codenames',version=version+1
WHERE placeholder.slug='codenames' AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games registered WHERE registered.module_id='codenames')
  AND NOT EXISTS (SELECT 1 FROM game_matches history WHERE history.game_id=placeholder.id AND history.game_slug<>'codenames');
--> statement-breakpoint
INSERT INTO games(slug,module_id,name,description,enabled,fallback_duration_minutes)
VALUES ('codenames','codenames','Codenames','Dê pistas, conecte palavras e descubra as cartas da sua equipe em salas abertas.',true,25)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO codenames_settings(id) VALUES (1);
--> statement-breakpoint
CREATE FUNCTION notify_continuous_board() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE room_code text;
BEGIN
  SELECT code INTO room_code FROM game_matches WHERE id=NEW.continuous_room_id;
  IF room_code IS NOT NULL THEN
    PERFORM pg_notify('croebet_matches', jsonb_build_object('kind','room','code',room_code,
      'directory',NEW.status IS DISTINCT FROM OLD.status,'matches',false)::text);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER notify_continuous_board_update AFTER UPDATE OF version,status ON game_matches
FOR EACH ROW WHEN (NEW.continuous_room_id IS NOT NULL) EXECUTE FUNCTION notify_continuous_board();
--> statement-breakpoint
CREATE FUNCTION archive_continuous_participant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM game_matches WHERE id=NEW.match_id AND continuous_room_id IS NOT NULL) THEN
    UPDATE game_test_archives SET participants=participants ||
      jsonb_build_array(jsonb_build_object('seat',NEW.seat,'userId',NEW.user_id,'name',NEW.name))
    WHERE id=NEW.match_id AND status='playing';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER archive_continuous_participant_insert AFTER INSERT ON game_match_players
FOR EACH ROW EXECUTE FUNCTION archive_continuous_participant();

--> statement-breakpoint
INSERT INTO codenames_words (word, normalized) VALUES
  ('Abajur','abajur'), ('Abelheira','abelheira'), ('Abóbora','abobora'), ('Abraço','abraco'), ('Abrigo','abrigo'),
  ('Açafrão','acafrao'), ('Açaí','acai'), ('Açude','acude'), ('Adesivo','adesivo'), ('Agulha','agulha'),
  ('Albatroz','albatroz'), ('Alcachofra','alcachofra'), ('Alecrim','alecrim'), ('Alfazema','alfazema'), ('Algodão','algodao'),
  ('Almanaque','almanaque'), ('Almofada','almofada'), ('Alpendre','alpendre'), ('Amarelo','amarelo'), ('Ameixa','ameixa'),
  ('Amêndoa','amendoa'), ('Amigo','amigo'), ('Amplificador','amplificador'), ('Ampulheta','ampulheta'), ('Anzol','anzol'),
  ('Apito','apito'), ('Arado','arado'), ('Aranha','aranha'), ('Arara','arara'), ('Arco','arco'),
  ('Areia','areia'), ('Argila','argila'), ('Armário','armario'), ('Arquipélago','arquipelago'), ('Arquivo','arquivo'),
  ('Arranha-céu','arranha-ceu'), ('Arroio','arroio'), ('Artesã','artesa'), ('Asa','asa'), ('Asfalto','asfalto'),
  ('Ateliê','atelie'), ('Atlas','atlas'), ('Aurora','aurora'), ('Avelã','avela'), ('Azulejo','azulejo'),
  ('Bacia','bacia'), ('Bailarina','bailarina'), ('Balança','balanca'), ('Balde','balde'), ('Bambolê','bambole'),
  ('Bananal','bananal'), ('Bandeira','bandeira'), ('Bandolim','bandolim'), ('Banjo','banjo'), ('Barraca','barraca'),
  ('Barreira','barreira'), ('Barriga','barriga'), ('Batata','batata'), ('Batom','batom'), ('Baú','bau'),
  ('Beija-flor','beija-flor'), ('Bengala','bengala'), ('Berinjela','berinjela'), ('Besouro','besouro'), ('Bicicleta','bicicleta'),
  ('Bigode','bigode'), ('Bilhete','bilhete'), ('Binóculo','binoculo'), ('Biruta','biruta'), ('Biscoito','biscoito'),
  ('Bisturi','bisturi'), ('Bobeira','bobeira'), ('Boca','boca'), ('Bolacha','bolacha'), ('Bolero','bolero'),
  ('Boliche','boliche'), ('Bombeiro','bombeiro'), ('Boné','bone'), ('Bordado','bordado'), ('Bosque','bosque'),
  ('Bússola','bussola'), ('Buzina','buzina'), ('Cabaça','cabaca'), ('Cabeleira','cabeleira'), ('Cabide','cabide'),
  ('Cacau','cacau'), ('Cachoeira','cachoeira'), ('Cadeado','cadeado'), ('Caderno','caderno'), ('Cais','cais'),
  ('Caixa','caixa'), ('Cajueiro','cajueiro'), ('Calçada','calcada'), ('Caldeira','caldeira'), ('Calendário','calendario'),
  ('Caligrafia','caligrafia'), ('Camaleão','camaleao'), ('Camarão','camarao'), ('Camélia','camelia'), ('Canário','canario'),
  ('Cancela','cancela'), ('Candeia','candeia'), ('Caneta','caneta'), ('Canoagem','canoagem'), ('Cantil','cantil'),
  ('Capela','capela'), ('Capitão','capitao'), ('Cápsula','capsula'), ('Caracol','caracol'), ('Carambola','carambola'),
  ('Cardume','cardume'), ('Carranca','carranca'), ('Casarão','casarao'), ('Casulo','casulo'), ('Cata-vento','cata-vento'),
  ('Catálogo','catalogo'), ('Catraca','catraca'), ('Cavalete','cavalete'), ('Cavalo','cavalo'), ('Cebola','cebola'),
  ('Cedro','cedro'), ('Cela','cela'), ('Centelha','centelha'), ('Centopeia','centopeia'), ('Cerca','cerca'),
  ('Cérebro','cerebro'), ('Cerrado','cerrado'), ('Cesta','cesta'), ('Chalé','chale'), ('Chaleira','chaleira'),
  ('Chapéu','chapeu'), ('Charada','charada'), ('Chave','chave'), ('Chimarrão','chimarrao'), ('Chocalho','chocalho'),
  ('Chumbo','chumbo'), ('Chuva','chuva'), ('Cineasta','cineasta'), ('Ciranda','ciranda'), ('Circo','circo'),
  ('Clarão','clarao'), ('Clarinete','clarinete'), ('Clipe','clipe'), ('Cocada','cocada'), ('Coelho','coelho'),
  ('Coleira','coleira'), ('Colmeia','colmeia'), ('Coluna','coluna'), ('Cometa','cometa'), ('Confete','confete'),
  ('Console','console'), ('Contorno','contorno'), ('Contrabaixo','contrabaixo'), ('Convés','conves'), ('Coragem','coragem'),
  ('Cordeiro','cordeiro'), ('Cordel','cordel'), ('Corneta','corneta'), ('Coturno','coturno'), ('Couve','couve'),
  ('Crachá','cracha'), ('Cratera','cratera'), ('Crina','crina'), ('Cristal','cristal'), ('Crochê','croche'),
  ('Crosta','crosta'), ('Cubo','cubo'), ('Cuíca','cuica'), ('Cupim','cupim'), ('Curral','curral'),
  ('Dado','dado'), ('Damasco','damasco'), ('Dançarino','dancarino'), ('Dardo','dardo'), ('Degrau','degrau'),
  ('Dendê','dende'), ('Dentadura','dentadura'), ('Deserto','deserto'), ('Desfile','desfile'), ('Detalhe','detalhe'),
  ('Diamante','diamante'), ('Dique','dique'), ('Disco','disco'), ('Dobradura','dobradura'), ('Dominó','domino'),
  ('Eclipse','eclipse'), ('Eco','eco'), ('Eixo','eixo'), ('Elástico','elastico'), ('Elevador','elevador'),
  ('Emblema','emblema'), ('Embornal','embornal'), ('Encruzilhada','encruzilhada'), ('Enguia','enguia'), ('Enigma','enigma'),
  ('Enxada','enxada'), ('Enxame','enxame'), ('Epílogo','epilogo'), ('Escada','escada'), ('Escama','escama'),
  ('Escarpa','escarpa'), ('Escotilha','escotilha'), ('Escova','escova'), ('Espátula','espatula'), ('Espiga','espiga'),
  ('Espiral','espiral'), ('Esponja','esponja'), ('Estação','estacao'), ('Estampa','estampa'), ('Estátua','estatua'),
  ('Estepes','estepes'), ('Estilingue','estilingue'), ('Estojo','estojo'), ('Estrela','estrela'), ('Etiqueta','etiqueta'),
  ('Eucalipto','eucalipto'), ('Fábula','fabula'), ('Faisão','faisao'), ('Fantasia','fantasia'), ('Farinha','farinha'),
  ('Farol','farol'), ('Figueira','figueira'), ('Filtro','filtro'), ('Fivela','fivela'), ('Flauta','flauta'),
  ('Flecha','flecha'), ('Floco','floco'), ('Floresta','floresta'), ('Foguete','foguete'), ('Fonógrafo','fonografo'),
  ('Fornalha','fornalha'), ('Fotografia','fotografia'), ('Frigideira','frigideira'), ('Fruteira','fruteira'), ('Furacão','furacao'),
  ('Gaiola','gaiola'), ('Galeão','galeao'), ('Galho','galho'), ('Galpão','galpao'), ('Gambá','gamba'),
  ('Garimpo','garimpo'), ('Gaveta','gaveta'), ('Geleia','geleia'), ('Gema','gema'), ('Gerânio','geranio'),
  ('Gibi','gibi'), ('Girafa','girafa'), ('Girassol','girassol'), ('Goma','goma'), ('Goteira','goteira'),
  ('Gralha','gralha'), ('Grampo','grampo'), ('Graviola','graviola'), ('Grinalda','grinalda'), ('Guarda-chuva','guarda-chuva'),
  ('Halter','halter'), ('Harmônica','harmonica'), ('Hélice','helice'), ('Hera','hera'), ('Hiena','hiena'),
  ('Hipopótamo','hipopotamo'), ('Horizonte','horizonte'), ('Horta','horta'), ('Hortelã','hortela'), ('Iate','iate'),
  ('Igarapé','igarape'), ('Ilha','ilha'), ('Ilhota','ilhota'), ('Ímã','ima'), ('Imprensa','imprensa'),
  ('Incenso','incenso'), ('Índigo','indigo'), ('Ingresso','ingresso'), ('Inhame','inhame'), ('Inseto','inseto'),
  ('Íris','iris'), ('Isca','isca'), ('Jabuticaba','jabuticaba'), ('Jacaré','jacare'), ('Janela','janela'),
  ('Jangada','jangada'), ('Jarra','jarra'), ('Javali','javali'), ('Jequitibá','jequitiba'), ('Joaninha','joaninha'),
  ('Joelho','joelho'), ('Jogo','jogo'), ('Jornada','jornada'), ('Kiwi','kiwi'), ('Lacre','lacre'),
  ('Lagoa','lagoa'), ('Lagosta','lagosta'), ('Lamparina','lamparina'), ('Lanterna','lanterna'), ('Lápide','lapide'),
  ('Lápis','lapis'), ('Lasanha','lasanha'), ('Latido','latido'), ('Lavanda','lavanda'), ('Leme','leme'),
  ('Lente','lente'), ('Leque','leque'), ('Letreiro','letreiro'), ('Lírio','lirio'), ('Livraria','livraria'),
  ('Lobo','lobo'), ('Lona','lona'), ('Lousa','lousa'), ('Louva-a-deus','louva-a-deus'), ('Lua','lua'),
  ('Lupa','lupa'), ('Luva','luva'), ('Macaco','macaco'), ('Maçaneta','macaneta'), ('Macarrão','macarrao'),
  ('Machado','machado'), ('Madrugada','madrugada'), ('Mala','mala'), ('Malabarista','malabarista'), ('Mamão','mamao'),
  ('Manjericão','manjericao'), ('Mapa','mapa'), ('Maracujá','maracuja'), ('Maratona','maratona'), ('Maré','mare'),
  ('Marfim','marfim'), ('Marimbondo','marimbondo'), ('Marmita','marmita'), ('Marreta','marreta'), ('Máscara','mascara'),
  ('Matagal','matagal'), ('Meia','meia'), ('Melodia','melodia'), ('Memória','memoria'), ('Mergulho','mergulho'),
  ('Miragem','miragem'), ('Mirante','mirante'), ('Mochila','mochila'), ('Molde','molde'), ('Moleque','moleque'),
  ('Morango','morango'), ('Mosaico','mosaico'), ('Mosquiteiro','mosquiteiro'), ('Muleta','muleta'), ('Mural','mural'),
  ('Museu','museu'), ('Musgo','musgo'), ('Nabo','nabo'), ('Nascente','nascente'), ('Neblina','neblina'),
  ('Neve','neve'), ('Ninho','ninho'), ('Novelo','novelo'), ('Oásis','oasis'), ('Obelisco','obelisco'),
  ('Oceano','oceano'), ('Ocre','ocre'), ('Odômetro','odometro'), ('Olho','olho'), ('Ombro','ombro'),
  ('Onça','onca'), ('Onda','onda'), ('Oráculo','oraculo'), ('Orégano','oregano'), ('Orla','orla'),
  ('Ouriço','ourico'), ('Paca','paca'), ('Paleta','paleta'), ('Palhaço','palhaco'), ('Palheta','palheta'),
  ('Panela','panela'), ('Papagaio','papagaio'), ('Papelão','papelao'), ('Paraquedas','paraquedas'), ('Parreiral','parreiral'),
  ('Passarela','passarela'), ('Patins','patins'), ('Pavão','pavao'), ('Pedágio','pedagio'), ('Pedra','pedra'),
  ('Peneira','peneira'), ('Peregrino','peregrino'), ('Periscópio','periscopio'), ('Pescador','pescador'), ('Peteca','peteca'),
  ('Pião','piao'), ('Picadeiro','picadeiro'), ('Picles','picles'), ('Pimenta','pimenta'), ('Pincel','pincel'),
  ('Pinheiro','pinheiro'), ('Pipoca','pipoca'), ('Piquenique','piquenique'), ('Piracema','piracema'), ('Pirilampo','pirilampo'),
  ('Pistache','pistache'), ('Planalto','planalto'), ('Pluma','pluma'), ('Polvo','polvo'), ('Porão','porao'),
  ('Porcelana','porcelana'), ('Porteira','porteira'), ('Pote','pote'), ('Praça','praca'), ('Prancheta','prancheta'),
  ('Prateleira','prateleira'), ('Precipício','precipicio'), ('Pregador','pregador'), ('Prensa','prensa'), ('Prímula','primula'),
  ('Proa','proa'), ('Quadrilha','quadrilha'), ('Quati','quati'), ('Quimera','quimera'), ('Quitanda','quitanda'),
  ('Rabeca','rabeca'), ('Raia','raia'), ('Rainha','rainha'), ('Raiz','raiz'), ('Ralo','ralo'),
  ('Rampa','rampa'), ('Rascunho','rascunho'), ('Rato','rato'), ('Rede','rede'), ('Redemoinho','redemoinho'),
  ('Refúgio','refugio'), ('Relâmpago','relampago'), ('Relógio','relogio'), ('Remendo','remendo'), ('Renda','renda'),
  ('Represa','represa'), ('Retrato','retrato'), ('Riacho','riacho'), ('Ribanceira','ribanceira'), ('Ribeirão','ribeirao'),
  ('Rinoceronte','rinoceronte'), ('Roda','roda'), ('Rolo','rolo'), ('Romã','roma'), ('Rosa','rosa'),
  ('Roteiro','roteiro'), ('Rouxinol','rouxinol'), ('Rubi','rubi'), ('Sabonete','sabonete'), ('Sacada','sacada'),
  ('Sacola','sacola'), ('Safira','safira'), ('Sagui','sagui'), ('Saia','saia'), ('Salgueiro','salgueiro'),
  ('Salsinha','salsinha'), ('Samambaia','samambaia'), ('Sapateiro','sapateiro'), ('Sapucaia','sapucaia'), ('Saracura','saracura'),
  ('Semente','semente'), ('Sereia','sereia'), ('Serra','serra'), ('Sextante','sextante'), ('Sino','sino'),
  ('Siri','siri'), ('Sombra','sombra'), ('Sótão','sotao'), ('Tabuleiro','tabuleiro'), ('Talismã','talisma'),
  ('Tamanduá','tamandua'), ('Tambor','tambor'), ('Tangerina','tangerina'), ('Tapete','tapete'), ('Tarrafa','tarrafa'),
  ('Tecla','tecla'), ('Telescópio','telescopio'), ('Tenda','tenda'), ('Tijolo','tijolo'), ('Timbre','timbre'),
  ('Tinta','tinta'), ('Tipógrafo','tipografo'), ('Torre','torre'), ('Trevo','trevo'), ('Trilho','trilho'),
  ('Trufa','trufa'), ('Tulipa','tulipa'), ('Túnel','tunel'), ('Urso','urso'), ('Urucum','urucum'),
  ('Uva','uva'), ('Vaga-lume','vaga-lume'), ('Vagalhão','vagalhao'), ('Vagem','vagem'), ('Vala','vala'),
  ('Vareta','vareta'), ('Vassoura','vassoura'), ('Veludo','veludo'), ('Ventania','ventania'), ('Verruma','verruma'),
  ('Vespa','vespa'), ('Vidraça','vidraca'), ('Vinagre','vinagre'), ('Violeta','violeta'), ('Violino','violino'),
  ('Vitrine','vitrine'), ('Vitrola','vitrola'), ('Viveiro','viveiro'), ('Vulcão','vulcao'), ('Xadrez','xadrez'),
  ('Xale','xale'), ('Xícara','xicara'), ('Xilofone','xilofone'), ('Zabumba','zabumba'), ('Zebra','zebra'),
  ('Zíper','ziper'), ('Zodíaco','zodiaco')
ON CONFLICT (normalized) DO NOTHING;
