import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
} from "viem";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";

export const BLINDCIRCLE_ABI = [
  { type: "function", name: "MAX_DISCOUNT_BPS", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  { type: "function", name: "MINIMUM_BIDS_TO_CLOSE", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "BIDDING_PERIOD", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "organizer", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "cycleId", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  { type: "function", name: "memberCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint16" }] },
  { type: "function", name: "biddingDeadline", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "phase", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "submittedCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint16" }] },
  { type: "function", name: "isMember", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "hasSubmitted", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "winner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "winningDiscountBps", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  {
    type: "function",
    name: "submitBid",
    stateMutability: "nonpayable",
    inputs: [
      { name: "encryptedDiscountBps", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
    ],
    outputs: [],
  },
  { type: "function", name: "closeBidding", stateMutability: "nonpayable", inputs: [], outputs: [] },
  {
    type: "function",
    name: "encryptedResultHandles",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "discountHandle", type: "bytes32" },
      { name: "winnerHandle", type: "bytes32" },
    ],
  },
  {
    type: "function",
    name: "revealResult",
    stateMutability: "nonpayable",
    inputs: [
      { name: "abiEncodedCleartexts", type: "bytes" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [],
  },
];

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function buildViemChain(chainId, rpcUrl, chainName, explorerUrl) {
  return defineChain({
    id: chainId,
    name: chainName || `Chain ${chainId}`,
    nativeCurrency:
      chainId === 97
        ? { name: "BNB", symbol: "tBNB", decimals: 18 }
        : { name: "BNB", symbol: "BNB", decimals: 18 },
    rpcUrls: {
      default: { http: [rpcUrl] },
    },
    ...(explorerUrl
      ? { blockExplorers: { default: { name: "BscScan", url: explorerUrl } } }
      : {}),
  });
}

function buildZamaChain({ chainId, rpcUrl, relayerUrl }) {
  if (chainId !== zamaBscTestnet.id) {
    throw new Error(
      `Unsupported Zama SDK chain ID ${chainId}. Configure BNB Smart Chain Testnet (97) for live FHE operations.`,
    );
  }
  return {
    ...zamaBscTestnet,
    ...(rpcUrl ? { network: rpcUrl } : {}),
    ...(relayerUrl ? { relayerUrl } : {}),
  };
}

let cachedSdk = null;
let cachedSdkKey = "";

function getZamaSdk({ chainId, rpcUrl, relayerUrl, ethereum, account, viemChain }) {
  const key = `${chainId}|${rpcUrl}|${relayerUrl}|${account || "readonly"}`;
  if (cachedSdk && cachedSdkKey === key) return cachedSdk;

  const publicClient = createPublicClient({ chain: viemChain, transport: http(rpcUrl) });
  const zamaChain = buildZamaChain({ chainId, rpcUrl, relayerUrl });

  const walletClient =
    ethereum && account
      ? createWalletClient({ account, chain: viemChain, transport: custom(ethereum) })
      : undefined;

  const config = createConfig({
    chains: [zamaChain],
    publicClient,
    ...(walletClient ? { walletClient, ethereum } : {}),
    relayers: {
      [zamaChain.id]: web({
        offloadEncrypt: "auto",
        offloadWorker: "/vendor/encrypt.worker.js",
      }),
    },
    // Static hosting without COOP/COEP headers runs single-threaded with bundled WASM chunks cleanly.
    runtime: {
      singleThread: true,
      wasmAssetLoadMode: "embedded-base64",
    },
  });

  if (cachedSdk && typeof cachedSdk.terminate === "function") {
    cachedSdk.terminate();
  }
  cachedSdk = new ZamaSDK(config);
  cachedSdkKey = key;
  return cachedSdk;
}

export async function ensureTargetChain(ethereum, { chainId, chainName, rpcUrl, explorerUrl }) {
  const hexChainId = `0x${chainId.toString(16)}`;
  const currentHex = await ethereum.request({ method: "eth_chainId" });
  if (parseInt(currentHex, 16) === chainId) return;

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hexChainId }],
    });
  } catch (error) {
    if (error?.code !== 4902) throw error;
    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hexChainId,
          chainName: chainName || "BNB Smart Chain Testnet",
          nativeCurrency: {
            name: "BNB",
            symbol: chainId === 97 ? "tBNB" : "BNB",
            decimals: 18,
          },
          rpcUrls: [rpcUrl],
          ...(explorerUrl ? { blockExplorerUrls: [explorerUrl] } : {}),
        },
      ],
    });
  }
}

export async function readCycleState(config, account = "") {
  const viemChain = buildViemChain(config.chainId, config.rpcUrl, config.chainName, config.explorerUrl);
  const publicClient = createPublicClient({ chain: viemChain, transport: http(config.rpcUrl) });
  const address = config.contractAddress;

  const [
    organizer,
    cycleId,
    memberCount,
    biddingDeadline,
    phase,
    submittedCount,
    winner,
    winningDiscountBps,
    maxDiscountBps,
    minBidsToClose,
  ] = await Promise.all([
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "organizer" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "cycleId" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "memberCount" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "biddingDeadline" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "phase" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "submittedCount" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "winner" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "winningDiscountBps" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "MAX_DISCOUNT_BPS" }),
    publicClient.readContract({ address, abi: BLINDCIRCLE_ABI, functionName: "MINIMUM_BIDS_TO_CLOSE" }),
  ]);

  let isMember = false;
  let hasSubmitted = false;
  if (account) {
    [isMember, hasSubmitted] = await Promise.all([
      publicClient.readContract({
        address,
        abi: BLINDCIRCLE_ABI,
        functionName: "isMember",
        args: [account],
      }),
      publicClient.readContract({
        address,
        abi: BLINDCIRCLE_ABI,
        functionName: "hasSubmitted",
        args: [account],
      }),
    ]);
  }

  return {
    organizer,
    cycleId: Number(cycleId),
    memberCount: Number(memberCount),
    biddingDeadline: Number(biddingDeadline),
    phase: Number(phase), // 0 = Open, 1 = AwaitingReveal, 2 = Revealed
    submittedCount: Number(submittedCount),
    winner: winner === ZERO_ADDRESS ? "" : winner,
    winningDiscountBps: Number(winningDiscountBps),
    maxDiscountBps: Number(maxDiscountBps),
    minBidsToClose: Number(minBidsToClose),
    isMember: Boolean(isMember),
    hasSubmitted: Boolean(hasSubmitted),
    isOrganizer: Boolean(account && organizer.toLowerCase() === account.toLowerCase()),
  };
}

export async function encryptAndSubmitBid(config, ethereum, account, discountBps) {
  await ensureTargetChain(ethereum, config);
  const viemChain = buildViemChain(config.chainId, config.rpcUrl, config.chainName, config.explorerUrl);
  const publicClient = createPublicClient({ chain: viemChain, transport: http(config.rpcUrl) });
  const walletClient = createWalletClient({ account, chain: viemChain, transport: custom(ethereum) });

  const sdk = getZamaSdk({
    chainId: config.chainId,
    rpcUrl: config.rpcUrl,
    relayerUrl: config.relayerUrl,
    ethereum,
    account,
    viemChain,
  });

  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ value: BigInt(discountBps), type: "euint64" }],
    contractAddress: config.contractAddress,
    userAddress: account,
  });

  const hash = await walletClient.writeContract({
    address: config.contractAddress,
    abi: BLINDCIRCLE_ABI,
    functionName: "submitBid",
    args: [encryptedValues[0], inputProof],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt };
}

export async function closeBiddingOnChain(config, ethereum, account) {
  await ensureTargetChain(ethereum, config);
  const viemChain = buildViemChain(config.chainId, config.rpcUrl, config.chainName, config.explorerUrl);
  const publicClient = createPublicClient({ chain: viemChain, transport: http(config.rpcUrl) });
  const walletClient = createWalletClient({ account, chain: viemChain, transport: custom(ethereum) });

  const hash = await walletClient.writeContract({
    address: config.contractAddress,
    abi: BLINDCIRCLE_ABI,
    functionName: "closeBidding",
    args: [],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt };
}

export async function decryptAndRevealOnChain(config, ethereum, account) {
  await ensureTargetChain(ethereum, config);
  const viemChain = buildViemChain(config.chainId, config.rpcUrl, config.chainName, config.explorerUrl);
  const publicClient = createPublicClient({ chain: viemChain, transport: http(config.rpcUrl) });
  const walletClient = createWalletClient({ account, chain: viemChain, transport: custom(ethereum) });

  const [discountHandle, winnerHandle] = await publicClient.readContract({
    address: config.contractAddress,
    abi: BLINDCIRCLE_ABI,
    functionName: "encryptedResultHandles",
  });

  const sdk = getZamaSdk({
    chainId: config.chainId,
    rpcUrl: config.rpcUrl,
    relayerUrl: config.relayerUrl,
    ethereum,
    account,
    viemChain,
  });

  const { abiEncodedClearValues, decryptionProof } = await sdk.decryption.decryptPublicValues([
    discountHandle,
    winnerHandle,
  ]);

  const hash = await walletClient.writeContract({
    address: config.contractAddress,
    abi: BLINDCIRCLE_ABI,
    functionName: "revealResult",
    args: [abiEncodedClearValues, decryptionProof],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const [winner, winningDiscountBps] = await Promise.all([
    publicClient.readContract({
      address: config.contractAddress,
      abi: BLINDCIRCLE_ABI,
      functionName: "winner",
    }),
    publicClient.readContract({
      address: config.contractAddress,
      abi: BLINDCIRCLE_ABI,
      functionName: "winningDiscountBps",
    }),
  ]);

  return {
    hash,
    receipt,
    winner: winner === ZERO_ADDRESS ? "" : winner,
    winningDiscountBps: Number(winningDiscountBps),
  };
}
