// Archive constraints keep Beta and Casual results outside official statistics.
export const finishedMatchForStats = `a.status='finished' and a.valid_for_stats
  and a.state->>'phase'='over' and a.ended_at<=now()`;

// Match each archived participant to the seat in the final projection. Use the
// engine's winner seats when present and scores for historical Flip 7 results.
export const finalMatchSeats = `
  cross join lateral jsonb_array_elements(a.participants) as participant(person)
  cross join lateral (
    select (person->>'seat')::int as seat_index,
           a.state->'players'->((person->>'seat')::int) as player
  ) as seat
  cross join lateral (
    select case
      when a.state ? 'winners' then a.state->'winners' @> jsonb_build_array(seat.seat_index)
      when a.state->'verdict' ? 'winners' then a.state->'verdict'->'winners' @> jsonb_build_array(seat.seat_index)
      else (seat.player->>'total')::numeric = (
        select max((p->>'total')::numeric) from jsonb_array_elements(a.state->'players') p
      )
    end as won
  ) as outcome
`;

export const humanMatchSeat = "seat.player->>'kind'='human'";
