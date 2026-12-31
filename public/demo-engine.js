export const CONTRIBUTION_CENTS = 20_000;
export const MEMBER_COUNT = 6;
export const MAX_DISCOUNT_BPS = 2_000;

export function createDemoRound() {
  return {
    bids: [
      { id: "member-1", name: "Amina K.", bidBps: 320, submittedAt: 1 },
      { id: "member-2", name: "Leo M.", bidBps: 275, submittedAt: 2 },
    ],
    settled: false,
    result: null,
  };
}

export function submitDemoBid(round, { id, name, bidBps }) {
  if (round.settled) throw new Error("This cycle has already settled.");
  if (round.bids.some((bid) => bid.id === id)) throw new Error("This member already submitted a bid.");
  if (!Number.isInteger(bidBps) || bidBps < 1 || bidBps > MAX_DISCOUNT_BPS) {
    throw new Error(`Enter a whole-number discount from 1 to ${MAX_DISCOUNT_BPS} basis points.`);
  }
  return {
    ...round,
    bids: [...round.bids, { id, name, bidBps, submittedAt: Date.now() }],
  };
}

export function settleDemoRound(round) {
  if (round.settled) throw new Error("This cycle has already settled.");
  if (round.bids.length < 2) throw new Error("At least two bids are required to settle.");

  const winner = [...round.bids].sort(
    (left, right) => right.bidBps - left.bidBps || left.submittedAt - right.submittedAt,
  )[0];
  const grossPotCents = CONTRIBUTION_CENTS * MEMBER_COUNT;
  const discountCents = Math.round((grossPotCents * winner.bidBps) / 10_000);
  const result = {
    winnerId: winner.id,
    winnerName: winner.name,
    payoutCents: grossPotCents - discountCents,
    memberCreditCents: Math.round(discountCents / (MEMBER_COUNT - 1)),
  };

  return { ...round, settled: true, result };
}
