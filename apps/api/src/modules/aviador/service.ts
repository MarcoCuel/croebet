import { setTimeout as delay } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import { aviadorLimits, aviadorMultiplier, aviadorPayout, aviadorRoundSchema, aviadorStateSchema, aviadorTimeTo, type AviadorBet } from "@croebet/shared";
import { ManagementError } from "../admin/service.ts";
import { issuanceAccountId } from "../economy/config.ts";
import { withShopAccount as withPlayerAccount } from "../shop/service.ts";
import { transferCroinsInTransaction, WalletError } from "../wallet/service.ts";
import { crashPoint, flightEnd, flightOutcome } from "./math.ts";

const maximumWaitMs = 5000;
type Round = {
  id: string; account_id: string; stake: number; auto_target: number | null; crash: number;
  settled_at: Date | null; cashout: number | null; payout: number | null; elapsed_ms: number;
};
const roundColumns = `id,account_id,stake,auto_target,crash,settled_at,cashout,payout,
  greatest(0,floor(extract(epoch from clock_timestamp()-started_at)*1000))::float8 as elapsed_ms`;
const flight = (round: Round) => ({ crash: round.crash, autoTarget: round.auto_target });

// O ponto de queda nunca sai da API enquanto o avião está no ar.
function publicRound(round: Round) {
  const base = { id: round.id, stake: round.stake, autoTarget: round.auto_target };
  if (!round.settled_at) return aviadorRoundSchema.parse({ ...base, status: "flying", elapsedMs: round.elapsed_ms });
  return aviadorRoundSchema.parse(round.cashout === null
    ? { ...base, status: "crashed", crash: round.crash }
    : { ...base, status: "cashed", crash: round.crash, cashout: round.cashout, payout: round.payout });
}

export async function unlockAviador(client: PoolClient, accountId: string) {
  await client.query("insert into aviador_unlocks(account_id) values($1) on conflict do nothing", [accountId]);
}
async function requireUnlock(db: Pool | PoolClient, accountId: string | undefined) {
  const unlocked = accountId && (await db.query("select 1 from aviador_unlocks where account_id=$1", [accountId])).rows.length;
  // Mesma resposta de uma rota inexistente: o jogo é segredo.
  if (!unlocked) throw new ManagementError(404, "NOT_FOUND", "Rota não encontrada.");
}
async function accountFor(pool: Pool, userId: string) {
  const { rows: [account] } = await pool.query<{ id: string }>("select id from wallet_accounts where user_id=$1", [userId]);
  await requireUnlock(pool, account?.id);
  return account.id;
}

async function settle(client: PoolClient, round: Round, cashout: number | null) {
  const payout = cashout === null ? null : aviadorPayout(round.stake, cashout);
  const receipt = payout === null ? null : await transferCroinsInTransaction(client, {
    scope: "aviador:payout", idempotencyKey: round.id, from: issuanceAccountId, to: round.account_id,
    actorAccountId: round.account_id, amount: payout, reason: "Prêmio no Aviador", reference: "Aviador",
  });
  const { rows: [settled] } = await client.query<Round>(`update aviador_rounds set settled_at=clock_timestamp(),cashout=$2,payout=$3,payout_operation_id=$4
    where id=$1 returning ${roundColumns}`, [round.id, cashout, payout, receipt?.operationId ?? null]);
  return settled;
}
async function lockRound(client: PoolClient, accountId: string, roundId: string) {
  const locked = await client.query("select 1 from aviador_rounds where id=$1 and account_id=$2 for update", [roundId, accountId]);
  if (!locked.rows.length) throw new ManagementError(404, "NOT_FOUND", "Voo não encontrado.");
  // Lido depois do lock: a espera por outra transação conta no tempo de voo.
  const { rows: [round] } = await client.query<Round>(`select ${roundColumns} from aviador_rounds where id=$1`, [roundId]);
  if (round.settled_at) return round;
  const outcome = flightOutcome(flight(round), round.elapsed_ms);
  return outcome ? settle(client, round, outcome.cashout) : round;
}
async function refreshRound(pool: Pool, accountId: string, roundId: string) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const round = await lockRound(client, accountId, roundId);
    await client.query("commit");
    return round;
  } catch (error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}

export async function readAviador(pool: Pool, userId: string) {
  const accountId = await accountFor(pool, userId);
  const { rows: [open] } = await pool.query<{ id: string }>("select id from aviador_rounds where account_id=$1 and settled_at is null", [accountId]);
  // Voos abandonados (aba fechada, API reiniciada) são apurados na volta do jogador.
  const active = open ? await refreshRound(pool, accountId, open.id) : null;
  const { rows } = await pool.query<Round>(`select ${roundColumns} from aviador_rounds
    where account_id=$1 and settled_at is not null order by started_at desc limit 20`, [accountId]);
  return aviadorStateSchema.parse({ active: active && !active.settled_at ? publicRound(active) : null, history: rows.map(publicRound) });
}

export async function placeAviadorBet(pool: Pool, userId: string, hash: string, input: AviadorBet) {
  return withPlayerAccount(pool, userId, hash, async (client, accountId) => {
    await requireUnlock(client, accountId);
    const { rows: [repeated] } = await client.query<Round>(`select ${roundColumns} from aviador_rounds where account_id=$1 and request_id=$2`, [accountId, input.requestId]);
    if (repeated) {
      if (repeated.stake !== input.stake || repeated.auto_target !== input.autoTarget)
        throw new ManagementError(409, "IDEMPOTENCY_CONFLICT", "Este pedido já foi usado em outro voo.");
      return publicRound(await lockRound(client, accountId, repeated.id));
    }
    const { rows: [open] } = await client.query<{ id: string }>("select id from aviador_rounds where account_id=$1 and settled_at is null", [accountId]);
    if (open && !(await lockRound(client, accountId, open.id)).settled_at)
      throw new ManagementError(409, "FLIGHT_IN_PROGRESS", "Você já tem um avião no ar.");
    try {
      const receipt = await transferCroinsInTransaction(client, {
        scope: `aviador:bet:${accountId}`, idempotencyKey: input.requestId, from: accountId, to: issuanceAccountId,
        actorAccountId: accountId, amount: input.stake, reason: "Aposta no Aviador", reference: "Aviador",
      });
      const { rows: [round] } = await client.query<Round>(`insert into aviador_rounds(account_id,request_id,stake,auto_target,crash,bet_operation_id)
        values($1,$2,$3,$4,$5,$6) returning ${roundColumns}`,
      [accountId, input.requestId, input.stake, input.autoTarget, crashPoint(), receipt.operationId]);
      return publicRound(round);
    } catch (error) {
      if (error instanceof WalletError && error.code === "INSUFFICIENT_FUNDS")
        throw new ManagementError(409, error.code, "Saldo insuficiente. A casa agradece a preferência.");
      throw error;
    }
  });
}

export async function cashOutAviador(pool: Pool, userId: string, hash: string, roundId: string) {
  return withPlayerAccount(pool, userId, hash, async (client, accountId) => {
    const round = await lockRound(client, accountId, roundId);
    // Já encerrado: devolve o desfecho confirmado, sem pagar de novo.
    if (round.settled_at) return publicRound(round);
    const multiplier = aviadorMultiplier(round.elapsed_ms);
    if (multiplier < aviadorLimits.minTarget) throw new ManagementError(409, "TOO_EARLY", "O avião nem saiu do chão.");
    return publicRound(await settle(client, round, multiplier));
  });
}

/** Responde quando o voo termina, ou após alguns segundos para o cliente perguntar de novo. */
export async function waitAviadorRound(pool: Pool, userId: string, roundId: string) {
  const accountId = await accountFor(pool, userId);
  const round = await refreshRound(pool, accountId, roundId);
  if (round.settled_at) return publicRound(round);
  // Sem conexão do pool retida durante a espera.
  await delay(Math.min(maximumWaitMs, Math.max(0, aviadorTimeTo(flightEnd(flight(round))) - round.elapsed_ms) + 5));
  return publicRound(await refreshRound(pool, accountId, roundId));
}
