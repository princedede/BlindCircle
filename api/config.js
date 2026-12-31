const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const CHAIN_DEFAULTS = {
  97: {
    name: "BNB Smart Chain Testnet",
    rpcUrl: "https://bsc-testnet.bnbchain.org",
    relayerUrl: "https://relayer.testnet.zama.org",
    explorerUrl: "https://testnet.bscscan.com",
  },
  56: {
    name: "BNB Smart Chain",
    rpcUrl: "https://bsc-dataseed.binance.org",
    relayerUrl: "",
    explorerUrl: "https://bscscan.com",
  },
  31337: {
    name: "Local Anvil",
    rpcUrl: "http://127.0.0.1:8545",
    relayerUrl: "",
    explorerUrl: "",
  },
};

export function buildPublicConfig(env = process.env) {
  const rawAddress = (env.BLINDCIRCLE_CONTRACT_ADDRESS || env.NEXT_PUBLIC_BLINDCIRCLE_ADDRESS || "").trim();
  const contractAddress = ADDRESS_RE.test(rawAddress) ? rawAddress : "";
  const parsedChainId = Number(env.BLINDCIRCLE_CHAIN_ID || 97);
  const chainId = Number.isInteger(parsedChainId) && parsedChainId > 0 ? parsedChainId : 97;
  const defaults = CHAIN_DEFAULTS[chainId] || CHAIN_DEFAULTS[97];

  return {
    mode: contractAddress ? "live" : "demo",
    chainId,
    chainName: defaults.name,
    contractAddress,
    rpcUrl: (env.BLINDCIRCLE_RPC_URL || defaults.rpcUrl).trim(),
    relayerUrl: (env.ZAMA_RELAYER_URL || defaults.relayerUrl).trim(),
    explorerUrl: defaults.explorerUrl,
  };
}

export default function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ message: "Method not allowed." });
  }

  response.setHeader("Cache-Control", "no-store");
  return response.status(200).json(buildPublicConfig());
}
