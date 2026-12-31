# BlindCircle contracts

This is the first on-chain privacy layer for BlindCircle. It implements sealed discount bidding with Zama fhEVM on BNB Chain.

## What this contract does

`src/BlindCircleSealedBidding.sol` creates one fixed-membership bidding cycle:

1. The organizer deploys a cycle with its member addresses.
2. Each member can submit one encrypted discount offer.
3. The contract checks the encrypted offer against the allowed range of 1 to 2,000 basis points. An out-of-range offer is converted to encrypted zero, without exposing which offer was invalid.
4. The contract compares offers while encrypted. A strictly greater offer replaces the current winner, so the first submitted offer wins a tie.
5. The organizer closes bidding after at least two members have submitted.
6. Only the winning discount and winner address are marked for public decryption.
7. Anyone may submit the KMS decryption proof. The contract verifies it against the exact two handles it stored, then publishes the verified result.

The member list and bid submission activity are public chain metadata. Individual discount values remain encrypted. FHE does not hide sender addresses, transaction timing, or the fact that a member submitted a bid.

## Deliberate scope boundary

This contract does **not** custody member contributions, transfer stablecoins, calculate or distribute payouts, or provide a complete rotating savings implementation. The current browser demo remains a separate simulation. Do not use real funds with this contract.

Before integrating token settlement, the project still needs a reviewed economic specification covering contribution funding, payout math, failed or missing contributions, refunds, cancellation, organizer powers, and the precise relationship between the winning discount and member credits.

## Toolchain

The Foundry project is isolated in this directory so it does not change the existing Node/Vercel demo.

Requirements:
- Foundry with Soldeer support
- Solidity 0.8.27
- Cancun EVM target

From the repository root:

```sh
cd contracts
forge soldeer install
forge test -vvv
```

The pinned dependencies and remappings are in `foundry.toml`. The tests use Zama's FHEVM Foundry test harness. That harness emulates encrypted operations for deterministic local tests; it is not a substitute for testnet testing with the live coprocessor, Gateway, and KMS.

## BNB deployment

The contract inherits `ZamaMultiChainConfig`, which selects the Zama configuration from `block.chainid`. This supports the local Foundry test environment and supported BNB networks without hard-coding protocol addresses. Do not deploy until the target network is confirmed against the current hackathon requirements and the official Zama network registry.

Use a dedicated test wallet and testnet only. Never commit private keys, seed phrases, RPC secrets, or relayer credentials.

## Integration contract

The frontend must encrypt each bid for the deployed `BlindCircleSealedBidding` address using the official Zama client SDK, then pass the external encrypted handle and input proof to `submitBid`.

After `closeBidding`, a relayer can read `encryptedResultHandles()`, request public decryption for those two handles, and submit the returned encoded cleartexts and KMS proof to `revealResult`.

The cleartext payload is two ABI words in this order: `uint64 winningDiscountBps`, then `address winner`. The Zama Foundry harness exposes this as `Plaintexts.abiEncoded()`. The contract verifies the proof against the stored handles before writing either public result.

No frontend encryption code, relayer integration, deployment script, or token settlement is included in this first contract layer.
