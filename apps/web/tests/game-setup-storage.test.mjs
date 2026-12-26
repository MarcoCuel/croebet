import { test } from "node:test";
import assert from "node:assert/strict";
import { readGamePreferences, saveGamePreferences } from "../features/games/setup-storage.ts";

test("preferências são independentes por conta e jogo e aceitam o formato já salvo", () => {
  const data = new Map([["croebet:flip7:setup", JSON.stringify({ count: 5, mode: "vengeance", brutal: true })]]);
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const legacy = { count: 5, options: { mode: "vengeance", brutal: true }, casual: false, entry: 0 };
  assert.deepEqual(readGamePreferences("flip7", "marco", storage), legacy);
  const casual = { ...legacy, casual: true, entry: 25 };
  saveGamePreferences("flip7", "marco", casual, storage);
  assert.deepEqual(readGamePreferences("flip7", "marco", storage), casual);
  assert.deepEqual(readGamePreferences("flip7", "beto", storage), legacy);

  const loveLetter = { count: 6, options: { mode: "modern", brutal: false }, casual: false, entry: 0 };
  saveGamePreferences("love-letter", "marco", loveLetter, storage);
  assert.deepEqual(readGamePreferences("love-letter", "marco", storage), loveLetter);
  assert.throws(() => saveGamePreferences("love-letter", "marco", { ...loveLetter, options: { mode: "classic", brutal: false } }, storage));
  assert.equal(readGamePreferences("love-letter", "marco", storage).count, 6);
  data.set("croebet:love-letter:setup:marco", "invalid");
  assert.deepEqual(readGamePreferences("love-letter", "marco", storage), {
    count: 2, options: { mode: "classic", brutal: false }, casual: false, entry: 0,
  });
});
