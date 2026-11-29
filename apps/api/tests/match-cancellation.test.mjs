import { test } from "node:test";
import assert from "node:assert/strict";
import { cancellationApproved } from "../dist/modules/matches/cancellation.js";

test("abandono coletivo mantém o quórum dos elegíveis, inclusive ausentes", () => {
  for (let eligible = 1; eligible <= 12; eligible++) {
    const required = Math.floor(eligible / 2) + 1;
    for (let approvals = 1; approvals <= eligible; approvals++) {
      assert.equal(cancellationApproved(approvals, eligible, false), approvals === eligible);
      assert.equal(cancellationApproved(approvals, eligible, true), approvals >= required);
    }
  }
});
