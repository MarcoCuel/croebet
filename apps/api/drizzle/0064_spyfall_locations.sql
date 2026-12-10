CREATE TABLE "spyfall_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" integer GENERATED ALWAYS AS IDENTITY (sequence name "spyfall_locations_position_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"category" text NOT NULL,
	"icon" text NOT NULL,
	"image_url" text,
	"identities" text[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "spyfall_location_fields" CHECK (char_length(btrim("spyfall_locations"."name")) between 1 and 80 and
    char_length(btrim("spyfall_locations"."category")) between 1 and 50 and cardinality("spyfall_locations"."identities") between 1 and 24 and "spyfall_locations"."version">0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "spyfall_location_name" ON "spyfall_locations" USING btree (lower("name"));
--> statement-breakpoint
INSERT INTO spyfall_locations (id, name, category, icon, image_url, identities) VALUES
  ('00000000-0000-4000-8000-000000000001', 'Buteco da praça', 'Alimentação', 'beer', '/games/spyfall/buteco-da-praca.webp', array['garçom', 'cliente', 'cozinheira']),
  ('00000000-0000-4000-8000-000000000002', 'Rádio comunitária', 'Comunicação', 'radio', '/games/spyfall/radio-comunitaria.webp', array['locutora', 'operador', 'convidado']),
  ('00000000-0000-4000-8000-000000000003', 'Brechó', 'Compras', 'shirt', '/games/spyfall/brecho.webp', array['costureira', 'cliente', 'caixa']),
  ('00000000-0000-4000-8000-000000000004', 'Rodoviária', 'Transporte', 'bus', '/games/spyfall/rodoviaria.webp', array['motorista', 'viajante', 'fiscal']),
  ('00000000-0000-4000-8000-000000000005', 'Cinema de rua', 'Cultura', 'clapperboard', '/games/spyfall/cinema-de-rua.webp', array['projecionista', 'bilheteira', 'espectador']),
  ('00000000-0000-4000-8000-000000000006', 'Feira livre', 'Comércio', 'store', '/games/spyfall/feira-livre.webp', array['feirante', 'freguês', 'carregador']),
  ('00000000-0000-4000-8000-000000000007', 'Biblioteca', 'Educação', 'book-open', '/games/spyfall/biblioteca.webp', array['bibliotecária', 'leitor', 'estudante']),
  ('00000000-0000-4000-8000-000000000008', 'Aquário', 'Lazer', 'fish', '/games/spyfall/aquario.webp', array['bióloga', 'mergulhador', 'visitante']),
  ('00000000-0000-4000-8000-000000000009', 'Circo', 'Entretenimento', 'tent', '/games/spyfall/circo.webp', array['acrobata', 'músico', 'bilheteiro']),
  ('00000000-0000-4000-8000-00000000000a', 'Museu', 'Cultura', 'landmark', '/games/spyfall/museu.webp', array['curadora', 'guia', 'visitante']),
  ('00000000-0000-4000-8000-00000000000b', 'Hotel', 'Hospedagem', 'bed-double', '/games/spyfall/hotel.webp', array['recepcionista', 'camareira', 'hóspede']),
  ('00000000-0000-4000-8000-00000000000c', 'Observatório', 'Ciência', 'telescope', '/games/spyfall/observatorio.webp', array['astrônoma', 'técnico', 'visitante']),
  ('00000000-0000-4000-8000-00000000000d', 'Estádio', 'Esporte', 'trophy', '/games/spyfall/estadio.webp', array['árbitro', 'torcedora', 'repórter']),
  ('00000000-0000-4000-8000-00000000000e', 'Teatro', 'Cultura', 'theater', '/games/spyfall/teatro.webp', array['atriz', 'figurinista', 'contrarregra']),
  ('00000000-0000-4000-8000-00000000000f', 'Padaria', 'Alimentação', 'croissant', '/games/spyfall/padaria.webp', array['padeiro', 'atendente', 'entregadora']),
  ('00000000-0000-4000-8000-000000000010', 'Escola de samba', 'Cultura', 'drum', '/games/spyfall/escola-de-samba.webp', array['passista', 'mestre de bateria', 'costureira']),
  ('00000000-0000-4000-8000-000000000011', 'Estaleiro', 'Indústria', 'ship', '/games/spyfall/estaleiro.webp', array['carpinteira', 'soldador', 'engenheira']),
  ('00000000-0000-4000-8000-000000000012', 'Parque de diversões', 'Lazer', 'ferris-wheel', '/games/spyfall/parque-de-diversoes.webp', array['operador', 'visitante', 'monitora']),
  ('00000000-0000-4000-8000-000000000013', 'Aeroporto', 'Transporte', 'plane', '/games/spyfall/aeroporto.webp', array['piloto', 'comissária', 'passageiro']),
  ('00000000-0000-4000-8000-000000000014', 'Praia', 'Lazer', 'umbrella', '/games/spyfall/praia.webp', array['salva-vidas', 'surfista', 'ambulante']),
  ('00000000-0000-4000-8000-000000000015', 'Balsa', 'Transporte', 'ship', '/games/spyfall/balsa.webp', array['marinheira', 'capitão', 'passageira']),
  ('00000000-0000-4000-8000-000000000016', 'Oficina de bicicletas', 'Serviços', 'bike', '/games/spyfall/oficina-de-bicicletas.webp', array['mecânica', 'ciclista', 'atendente']),
  ('00000000-0000-4000-8000-000000000017', 'Sebo', 'Livros', 'library-big', '/games/spyfall/sebo.webp', array['livreira', 'colecionador', 'ilustradora']),
  ('00000000-0000-4000-8000-000000000018', 'Salão de beleza', 'Cuidados', 'scissors', '/games/spyfall/salao-de-beleza.webp', array['cabeleireira', 'cliente', 'manicure']),
  ('00000000-0000-4000-8000-000000000019', 'Planetário', 'Ciência', 'orbit', '/games/spyfall/planetario.webp', array['guia', 'professora', 'aluna']),
  ('00000000-0000-4000-8000-00000000001a', 'Estúdio de dança', 'Artes', 'music', '/games/spyfall/estudio-de-danca.webp', array['coreógrafo', 'dançarina', 'pianista']),
  ('00000000-0000-4000-8000-00000000001b', 'Mercado de flores', 'Comércio', 'flower', '/games/spyfall/mercado-de-flores.webp', array['florista', 'jardineiro', 'entregador']),
  ('00000000-0000-4000-8000-00000000001c', 'Ateliê de cerâmica', 'Artes', 'palette', '/games/spyfall/atelie-de-ceramica.webp', array['oleira', 'aprendiz', 'modelo']),
  ('00000000-0000-4000-8000-00000000001d', 'Mirante', 'Turismo', 'mountain', '/games/spyfall/mirante.webp', array['fotógrafa', 'guia', 'turista']),
  ('00000000-0000-4000-8000-00000000001e', 'Estação de trem', 'Transporte', 'train-front', '/games/spyfall/estacao-de-trem.webp', array['maquinista', 'fiscal', 'passageiro']);
