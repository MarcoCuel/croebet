import assert from "node:assert/strict";
import { test } from "node:test";
import { realtimeSocket, retainRealtimeSocket, subscribePersonalMatches } from "../lib/realtime.ts";

test("partidas já recebidas chegam ao menu que assina depois, apenas na sessão correspondente", (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  const release = retainRealtimeSocket("conta-a");
  t.after(release);
  const socket = realtimeSocket();
  const snapshot = { items: [
    { code: "ABCDEF123456", game: "flip7", gameName: "Flip 7", status: "playing", development: false, yourTurn: false, turnKey: null, participants: [] },
    { code: "ABCDEF654321", game: "coup", gameName: "Coup", status: "playing", development: true, yourTurn: false, turnKey: null, participants: [] },
  ] };
  socket.emitReserved("personal-matches", snapshot);

  const received = [];
  t.after(subscribePersonalMatches("conta-a", value => received.push(value)));
  assert.deepEqual(received, [snapshot]);
  socket.emitReserved("personal-matches", {});
  assert.deepEqual(received, [snapshot]);

  const nextAccount = [];
  t.after(retainRealtimeSocket("conta-b"));
  t.after(subscribePersonalMatches("conta-b", value => nextAccount.push(value)));
  assert.deepEqual(nextAccount, []);
  socket.emitReserved("personal-matches", { items: [] });
  assert.deepEqual(nextAccount, [{ items: [] }]);
  assert.deepEqual(received, [snapshot]);
});
