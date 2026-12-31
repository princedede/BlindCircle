import test from "node:test";
import assert from "node:assert/strict";
import {
  createDemoRound,
  settleDemoRound,
  submitDemoBid,
} from "../public/demo-engine.js";

test("settlement picks the highest discount but exposes only winner and payout", () => {
  const result = settleDemoRound(createDemoRound());
  assert.equal(result.result.winnerId, "member-1");
  assert.equal(result.result.payoutCents, 116_160);
  assert.equal("bidBps" in result.result, false);
  assert.equal("bids" in result.result, false);
});

test("demo bid input rejects duplicates and out-of-range values", () => {
  const round = createDemoRound();
  assert.throws(
    () => submitDemoBid(round, { id: "member-1", name: "Amina", bidBps: 250 }),
    /already submitted/,
  );
  assert.throws(
    () => submitDemoBid(round, { id: "member-3", name: "You", bidBps: 2001 }),
    /basis points/,
  );
});

test("a settled cycle cannot accept bids or settle again", () => {
  const round = settleDemoRound(createDemoRound());
  assert.throws(
    () => submitDemoBid(round, { id: "member-3", name: "You", bidBps: 250 }),
    /already settled/,
  );
  assert.throws(() => settleDemoRound(round), /already settled/);
});
