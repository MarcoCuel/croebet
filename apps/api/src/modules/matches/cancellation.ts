import type { Pool, PoolClient } from "pg";
import { cancellationDurationSeconds } from "@croebet/shared";
import { refundCancelledMatch } from "./economy.ts";

const overdue = "status='pending' and created_at <= clock_timestamp() - $1 * interval '1 second'";

export function cancellationApproved(approvals: number, eligible: number, expired: boolean) {
  return expired ? approvals * 2 > eligible : approvals === eligible;
}

export async function hasExpiredCancellation(client: PoolClient, matchId: string) {
  const result = await client.query(`select 1 from game_match_cancellations where ${overdue} and match_id=$2`, [cancellationDurationSeconds, matchId]);
  return result.rows.length > 0;
}

/** The caller holds the room lock. Publish the vote result and any refund together. */
export async function resolveCancellation(client: PoolClient, room: { id: string; code: string }, proposalId: string, status: "accepted" | "rejected" | "closed") {
  if (status === "accepted") await refundCancelledMatch(client, room.id, room.code, "Devolução por abandono coletivo");
  await client.query("update game_match_cancellations set status=$2,resolved_at=clock_timestamp() where id=$1", [proposalId, status]);
  await client.query("update game_matches set status=$2,version=version+1,updated_at=clock_timestamp() where id=$1", [room.id, status === "accepted" ? "abandoned" : "playing"]);
}

export async function expireCancellations(pool: Pool) {
  const due = await pool.query<{ match_id: string; id: string }>(
    `select match_id,id from game_match_cancellations where ${overdue} order by created_at,id`, [cancellationDurationSeconds],
  );
  const failures: unknown[] = [];
  for (const candidate of due.rows) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const room = (await client.query<{ id: string; code: string }>(
        "select id,code from game_matches where id=$1 and status='playing' and not development for update skip locked", [candidate.match_id],
      )).rows[0];
      if (room) {
        // A vote, controller change or another worker may have won the room lock first.
        const proposal = (await client.query<{ approvals: number; eligible: number }>(
          `select jsonb_array_length(accepted_user_ids) as approvals, jsonb_array_length(eligible_user_ids) as eligible
           from game_match_cancellations where ${overdue} and id=$2 and match_id=$3`, [cancellationDurationSeconds, candidate.id, room.id],
        )).rows[0];
        if (proposal) {
          const approved = cancellationApproved(proposal.approvals, proposal.eligible, true);
          await resolveCancellation(client, room, candidate.id, approved ? "accepted" : "closed");
        }
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      failures.push(error);
    } finally {
      client.release();
    }
  }
  if (failures.length) throw new AggregateError(failures, "Falha ao apurar propostas de abandono.");
}
