import { test } from "node:test";
import assert from "node:assert/strict";
import { createMatchSchema, gameDefinitions, gameSettingLabels, maxGamePlayers, gameOptionsForPlayers } from "../dist/index.js";

test("quantidade usa todos os modos e mantém a configuração compatível atual",()=>{
  const definition=gameDefinitions["love-letter"];
  const classic={mode:"classic",brutal:false},modern={mode:"modern",brutal:false};
  assert.equal(maxGamePlayers(definition,classic),6);
  assert.deepEqual(gameOptionsForPlayers(definition,classic,6),modern);
  assert.deepEqual(gameOptionsForPlayers(definition,classic,4),classic);
  assert.deepEqual(gameOptionsForPlayers(definition,modern,2),modern);
  assert.throws(()=>gameOptionsForPlayers(definition,classic,7));
  assert.throws(()=>gameOptionsForPlayers(definition,classic,1));
});

test("jogos de limite fixo preservam modo e opções ao ajustar jogadores",()=>{
  const definition=gameDefinitions.flip7,options={mode:"vengeance",brutal:true};
  assert.equal(maxGamePlayers(definition,options),12);
  assert.deepEqual(gameOptionsForPlayers(definition,options,2),options);
  assert.deepEqual(gameOptionsForPlayers(definition,options,12),options);
});

test("Coup preserva a configuração da sala e aplica os padrões às opções legadas",()=>{
  const definition=gameDefinitions.coup;
  const legacy={mode:"social",brutal:false};
  const options={...legacy,reactionSeconds:"30",variantCards:true};
  const input={requestId:"93089d02-0b34-4b78-9d3e-f2679c190b5c",game:"coup",capacity:10,options,development:true};
  assert.deepEqual(definition.options.parse(legacy),{...legacy,reactionSeconds:"15",variantCards:false});
  assert.deepEqual(gameSettingLabels(definition,legacy),["15 s"]);
  assert.deepEqual(gameSettingLabels(definition,options),["30 s","Cartas variantes"]);
  assert.deepEqual(gameOptionsForPlayers(definition,options,10),options);
  assert.deepEqual(createMatchSchema.parse(input).options,options);
  assert.equal(createMatchSchema.safeParse({...input,options:{...options,reactionSeconds:"25"}}).success,false);
  assert.equal(createMatchSchema.safeParse({...input,game:"dixit",capacity:3}).success,false);
});
