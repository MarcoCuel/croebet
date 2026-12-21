import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { wordBankQuerySchema } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { readWordBank } from "../../dist/modules/games/codenames/word-bank.js";

test("filtro do banco é aplicado antes da paginação e preserva visibilidade pública", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Use um banco exclusivo de teste");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const actor = randomUUID();
  await pool.query("insert into users(id,username,display_name,password_hash) values($1,$2,'Filtro','test')", [actor, "Filtro_" + actor.replaceAll("-", "").slice(0, 12)]);
  const prefix = "Filtro " + actor.replaceAll("-", "").replace(/[0-9]/g, digit => String.fromCharCode(103 + Number(digit))).slice(0, 12);
  for (let index = 0; index < 65; index++) {
    const word = prefix + " " + String.fromCharCode(65 + Math.floor(index / 26), 65 + index % 26);
    await pool.query("insert into codenames_words(word,normalized,active) values($1,lower($1),$2)", [word, index !== 64]);
  }
  for (const status of ["pending", "approved", "rejected", "moderated"]) {
    const word = prefix + " " + status;
    await pool.query("insert into codenames_suggestions(author_id,word,normalized,kind,status) values($1,$2,lower($2),'add',$3)", [actor, word, status]);
  }
  const read = (status, admin = true, offset = 0) => readWordBank(pool, actor, wordBankQuerySchema.parse({ q: prefix, status, offset }), admin);
  assert.equal((await read("all")).words.length, 30);
  assert.equal((await read("all")).more, true);
  assert.equal((await read("all", true, 30)).words.length, 30);
  assert.equal((await read("all", true, 60)).words.length, 5);
  assert.equal((await read("active")).more, true);
  assert.equal((await read("active", true, 30)).words.length, 30);
  assert.equal((await read("active", true, 60)).words.length, 4);
  assert.equal((await read("all", false)).words.length, 60);
  assert.equal((await read("all", false)).more, true);
  assert.equal((await read("all", false, 60)).words.length, 4);
  assert.equal((await read("all", false, 60)).more, false);
  assert.deepEqual((await read("all")).totals, { words: 65, suggestions: 4, mine: 4 });
  assert.deepEqual((await read("all", false, 60)).totals, { words: 64, suggestions: 4, mine: 4 });
  const inactive = await read("inactive");
  assert.equal(inactive.words.length, 1);
  assert.equal(inactive.words[0].active, false);
  assert.equal(inactive.more, false);
  assert.equal((await read("inactive", false)).words.length, 0);
  for (const status of ["pending", "approved", "rejected", "moderated"]) {
    const result = await read(status);
    assert.equal(result.suggestions.length, 1);
    assert.equal(result.suggestions[0].status, status);
  }
  const stranger = randomUUID();
  const hidden = await readWordBank(pool, stranger, wordBankQuerySchema.parse({ q: prefix, status: "moderated" }));
  assert.equal(hidden.suggestions.length, 0);
  assert.deepEqual(hidden.totals, { words: 0, suggestions: 0, mine: 0 });
});
