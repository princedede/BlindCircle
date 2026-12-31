# BlindCircle

**Private rotating savings, designed for real communities.** BlindCircle is a hackathon prototype for the Zama track: members submit sealed discount bids for a rotating savings pot, and a future fhEVM contract will compare them without exposing losing bids.

## What works in this repository

- Responsive savings-circle dashboard with a three-member, interactive local demo.
- Demo bidding and settlement: the highest entered discount wins; only the winner and payout are shown in the result.
- Optional injected-wallet connection to read the current account address.
- Vercel serverless health endpoint that verifies a Neon connection without returning credentials or writing user data.
- Neon schema for public circle/cycle metadata. There are deliberately no columns for bid values, participant identities, or ciphertexts.

## Important prototype boundary

The browser demo is **not FHE, not a blockchain transaction, and not financial software**. Demo bid values exist in browser memory so the animation can calculate a result. The generated demo receipt is not encrypted and is not sent to a chain. Do not deposit real funds or describe the current demo as confidential. The hackathon pitch depends on replacing this simulation with Zama fhEVM ciphertext inputs, contract-side encrypted comparison, audited settlement logic, and a supported BNB testnet deployment.

The connected-wallet button only requests an account from an injected EVM wallet; it does not switch networks, request signatures, or submit transactions.

## Run locally

Requires Node.js 20 or later. No frontend build or install is needed to run the demo:

```sh
npm start
```

Open <http://localhost:3000>. Run the focused demo-engine tests with:

```sh
npm test
```

## Neon and Vercel

1. Create a free Neon project and copy its pooled connection string to `DATABASE_URL` in Vercel project settings. Keep it server-side; do not use a `NEXT_PUBLIC_` prefix.
2. Run `sql/schema.sql` in the Neon SQL editor.
3. Deploy this repository to Vercel. `/api/health` reports whether the server can reach Neon; it never returns the connection string.
4. Use Vercel's free Hobby plan for a personal hackathon demo, subject to current plan limits.

Without `DATABASE_URL`, the health endpoint returns `503` with a configuration message. The local demo still works.

## BNB testnet / Zama integration before launch

This repository is **not deployed to BNB Chain**. Do not set `NEXT_PUBLIC_BLINDCIRCLE_ADDRESS` until all of the following are complete:

1. Confirm the hackathon's supported network, Zama fhEVM version, deployment guide, and deadline on the official event page. The supplied event URL could not be fetched from this environment.
2. Implement and test the fhEVM contract with the event's supported Zama Solidity/relayer versions. The browser must encrypt bids using the official relayer SDK; the contract must validate external ciphertext proofs and compare encrypted rates. Keep losing bid handles unauthorized for public decryption.
3. Define and test round membership, fixed contributions, tie-breaking, bid caps, refund/failure behavior, encrypted payout accounting, and the winning-result decryption authorization. Use a test token and testnet only.
4. Deploy the contract to the hackathon-approved BNB testnet from a test wallet, verify the contract, then connect the UI to that network and deployed address.
5. Test with separate wallets, inspect the chain to confirm bid inputs are ciphertexts, and disclose exactly which values become public after settlement.

The BNB network, contract address, stablecoin, Zama relayer endpoint, and deployment credentials are intentionally not guessed or hard-coded. Never paste a wallet seed phrase or private key into this repository.
