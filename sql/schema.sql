-- Public metadata only. Never store plaintext bids, participant identities,
-- bid ciphertexts, decryption keys, or wallet-linked savings histories here.
CREATE TABLE IF NOT EXISTS circles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contribution_cents INTEGER NOT NULL CHECK (contribution_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USDC',
  member_count INTEGER NOT NULL CHECK (member_count > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cycles (
  circle_id TEXT NOT NULL REFERENCES circles(id),
  cycle_number INTEGER NOT NULL CHECK (cycle_number > 0),
  status TEXT NOT NULL CHECK (status IN ('open', 'settled', 'cancelled')),
  opens_at TIMESTAMPTZ NOT NULL,
  settled_at TIMESTAMPTZ,
  PRIMARY KEY (circle_id, cycle_number)
);
