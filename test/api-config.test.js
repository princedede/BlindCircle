import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicConfig } from "../api/config.js";

test("buildPublicConfig defaults to demo mode on BNB Testnet", () => {
  const cfg = buildPublicConfig({});
  assert.equal(cfg.mode, "demo");
  assert.equal(cfg.chainId, 97);
  assert.equal(cfg.contractAddress, "");
  assert.equal(cfg.rpcUrl, "https://bsc-testnet.bnbchain.org");
  assert.equal(cfg.relayerUrl, "https://relayer.testnet.zama.org");
});

test("buildPublicConfig enables live mode with valid contract address", () => {
  const address = "0x1234567890abcdef1234567890abcdef12345678";
  const cfg = buildPublicConfig({
    BLINDCIRCLE_CONTRACT_ADDRESS: address,
    BLINDCIRCLE_CHAIN_ID: "97",
  });
  assert.equal(cfg.mode, "live");
  assert.equal(cfg.contractAddress, address);
  assert.equal(cfg.chainId, 97);
});

test("buildPublicConfig ignores malformed contract addresses", () => {
  const cfg = buildPublicConfig({
    BLINDCIRCLE_CONTRACT_ADDRESS: "not-an-address",
  });
  assert.equal(cfg.mode, "demo");
  assert.equal(cfg.contractAddress, "");
});
