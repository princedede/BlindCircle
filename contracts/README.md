# BlindCircle contracts

This is the first on-chain privacy layer for BlindCircle. It implements sealed discount bidding with Zama fhEVM on BNB Chain.

## What this contract does

`src/BlindCircleSealedBidding.sol` creates one fixed-membership bidding cycle:

1. The organizer deploys a cycle with its member addresses. The bidding deadline is set to `block.timestamp + BIDDING_PERIOD` (`1 days`).
2. Each member can submit one encrypted discount offer before `biddingDeadline`.
3. The contract checks the encrypted offer against the allowed range of 1 to 2,000 basis points. An out-of-range offer is converted to encrypted zero, without exposing which offer was invalid.
4. The contract compares offers while encrypted. A strictly greater offer replaces the current winner, so the first submitted offer wins a tie.
5. Before `biddingDeadline`, only the organizer can close bidding once at least two members have submitted. Once `biddingDeadline` is reached, **anyone** can call `closeBidding()` (preventing an inactive organizer from stalling the cycle).
6. Only the winning discount and winner address are marked for public decryption.
7. Anyone may submit the KMS decryption proof. The contract verifies it against the exact two handles it stored, then publishes the verified result.

The member list and bid submission activity are public chain metadata. Individual discount values remain encrypted. FHE does not hide sender addresses, transaction timing, or the fact that a member submitted a bid.

## Deliberate scope boundary

This contract does **not** custody member contributions, transfer stablecoins, calculate or distribute payouts, or provide a complete rotating savings implementation. Do not use real funds with this contract.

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

## BNB Smart Chain Testnet deployment

The contract inherits `ZamaMultiChainConfig`, which selects the Zama host configuration from `block.chainid` (supporting BNB Chain Testnet `97`, BNB Chain Mainnet `56`, and local `31337`).

Use a dedicated test wallet funded with testnet BNB (`tBNB`) only. Never commit private keys, seed phrases, RPC secrets, or relayer credentials.

```sh
cd contracts
export ORGANIZER_ADDRESS="0xYourOrganizerAddress"
export MEMBER_ADDRESSES="0xMember1,0xMember2,0xMember3"
export CYCLE_ID=1

forge script script/DeployBlindCircle.s.sol:DeployBlindCircle \
  --rpc-url https://bsc-testnet.bnbchain.org \
  --account your-testnet-keystore \
  --broadcast \
  --verify \
  --etherscan-api-key "$BSCSCAN_API_KEY"
```

After deployment:
1. Copy the logged contract address into `BLINDCIRCLE_CONTRACT_ADDRESS` in Vercel project settings (with `BLINDCIRCLE_CHAIN_ID=97`).
2. Redeploy Vercel so `/api/config` switches the frontend from local demo mode to live BNB Testnet mode.
3. Run an end-to-end check with separate member wallets (encrypt bid → submit → close → public decrypt via Zama KMS → `revealResult`).

## Integration contract

The frontend uses the current Zama SDK (`@zama-fhe/sdk` v3.10+, bundled from `src/chain-client.js`) with the built-in `bscTestnet` preset (chain ID `97`, relayer `https://relayer.testnet.zama.org`, no API key required on testnet):

- `sdk.encrypt({ values: [{ value: BigInt(bps), type: "euint64" }], contractAddress, userAddress })` produces `(encryptedValues[0], inputProof)` for `submitBid`.
- After `closeBidding()`, `sdk.decryption.decryptPublicValues([discountHandle, winnerHandle])` returns `{ abiEncodedClearValues, decryptionProof }` to pass straight into `revealResult`.

The cleartext payload is two ABI words in this order: `uint64 winningDiscountBps`, then `address winner`. The contract verifies the KMS signature against the stored handles before writing either public result.
