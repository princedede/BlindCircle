# BlindCircle

**Private rotating savings, designed for real communities.** BlindCircle is a hackathon prototype for the BNB Privacy Hackathon (Zama track). Members submit sealed discount bids for a rotating savings pot. The smart contract compares those bids while encrypted using Zama fhEVM on BNB Smart Chain Testnet (chain ID `97`).

## What works in this repository

- Responsive savings-circle dashboard that runs in **local demo mode** by default, and automatically switches to **live BNB Testnet mode** when `BLINDCIRCLE_CONTRACT_ADDRESS` is configured via `/api/config`.
- Browser-side Zama FHE client (`src/chain-client.js`, bundled via `npm run build`) using `@zama-fhe/sdk` v3.10 and `viem` for encrypted `submitBid`, `closeBidding`, Zama KMS `decryptPublicValues`, and on-chain `revealResult`.
- Wallet connection with automatic BNB Smart Chain Testnet (`97`) switching/adding.
- Vercel serverless APIs:
  - `/api/health` — checks Neon connectivity without exposing credentials (`200` with `connected` or `not_configured`; `503` if Neon is unreachable).
  - `/api/config` — serves public runtime chain/contract config (`mode: "demo" | "live"`).
  - `/api/circles` — metadata-only `GET`/`POST` endpoints for Neon (`circles` and `cycles`; deliberately no bid values, identities, or ciphertexts).
- Zama fhEVM sealed-bidding contract, Foundry test suite (18 tests covering bidding, tie-breaks, deadline enforcement, invalid proofs, and constructor guards), and BNB Chain deploy script under `contracts/`.
- GitHub Actions CI (`.github/workflows/ci.yml`) running Node tests, web build, and Foundry contract tests on every push and PR.

## Important prototype boundary

In **demo mode** (no `BLINDCIRCLE_CONTRACT_ADDRESS` set), the browser simulation is **not FHE, not a blockchain transaction, and not financial software**. In **live testnet mode**, bid encryption, comparison, and KMS-verified winner revelation run on BNB Smart Chain Testnet (`97`), but `BlindCircleSealedBidding.sol` still does **not** custody contributions or transfer/payout funds. Do not deposit real funds.

## Run locally

Requires Node.js 20 or later:

```sh
npm install
npm run build
npm test
npm start
```

Open <http://localhost:3000>. To test against a deployed BNB Testnet contract locally, set `BLINDCIRCLE_CONTRACT_ADDRESS` (and optionally `BLINDCIRCLE_CHAIN_ID=97`) before running `npm start`.

## Neon and Vercel

1. Create a free Neon project and copy its pooled connection string to `DATABASE_URL` in Vercel project settings. Keep it server-side only.
2. Run `sql/schema.sql` in the Neon SQL editor.
3. Deploy this repository to Vercel (configured via `vercel.json` to run `npm run build` and serve `public/`).
   - Without `DATABASE_URL`, `/api/health` returns `200` with `{ "status": "not_configured" }` and the app still works.
   - Without `BLINDCIRCLE_CONTRACT_ADDRESS`, `/api/config` returns `{ "mode": "demo" }` and the app stays in local simulation mode.

## Deploy to BNB Smart Chain Testnet

1. Deploy `contracts/src/BlindCircleSealedBidding.sol` using `contracts/script/DeployBlindCircle.s.sol` (see [`contracts/README.md`](contracts/README.md) for the exact `forge script` command).
2. Verify the contract on BscScan Testnet.
3. Set `BLINDCIRCLE_CONTRACT_ADDRESS` (and `BLINDCIRCLE_CHAIN_ID=97`) in Vercel project settings and redeploy.
4. Test with separate member wallets on BNB Testnet, inspect the transaction input data on BscScan to verify bids are ciphertexts, close bidding, and run `Decrypt & reveal winner`.

The Zama testnet relayer (`https://relayer.testnet.zama.org`) requires no API key on BNB Testnet (`97`). Never paste or commit a wallet seed phrase or private key into this repository.
