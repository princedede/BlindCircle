import {
  CONTRIBUTION_CENTS,
  MEMBER_COUNT,
  createDemoRound,
  settleDemoRound,
  submitDemoBid,
} from "./demo-engine.js";

const $ = (selector) => document.querySelector(selector);
const toast = $("#toast");

let round = createDemoRound();
let walletAddress = "";
let appConfig = { mode: "demo", chainId: 97, chainName: "BNB Smart Chain Testnet", contractAddress: "", explorerUrl: "" };
let chainClient = null;
let liveState = null;
let toastTimer;

function notify(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 4000);
}

function shortAddress(address) {
  return address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "";
}

function formatMoney(cents) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function formatTimeRemaining(deadlineSeconds) {
  const remaining = Math.max(0, deadlineSeconds - Math.floor(Date.now() / 1000));
  if (remaining === 0) return "Deadline passed";
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  return `${String(hours).padStart(2, "0")}h : ${String(minutes).padStart(2, "0")}m`;
}

function updateSealedCount(count) {
  const value = typeof count === "number" ? count : round.bids.length;
  $("#sealed-count").textContent = `${String(value).padStart(2, "0")} sealed`;
}

function createActivityRow({ symbol, symbolClass, title, description, amount, time }) {
  const activity = document.createElement("div");
  activity.className = "activity-row new-activity";
  const symbolElement = document.createElement("span");
  symbolElement.className = `activity-symbol ${symbolClass}`;
  symbolElement.textContent = symbol;
  const descriptionElement = document.createElement("span");
  descriptionElement.className = "activity-desc";
  const titleElement = document.createElement("strong");
  titleElement.textContent = title;
  const detailElement = document.createElement("small");
  detailElement.textContent = description;
  descriptionElement.append(titleElement, detailElement);
  const amountElement = document.createElement("span");
  amountElement.className = `activity-amount ${amount === "••••••" ? "muted-amount" : ""}`;
  amountElement.textContent = amount;
  const timeElement = document.createElement("span");
  timeElement.className = "activity-time";
  timeElement.textContent = time;
  activity.append(symbolElement, descriptionElement, amountElement, timeElement);
  return activity;
}

function setReceiptText(text) {
  $("#receipt").textContent = text;
}

function updateLiveUI() {
  if (!liveState || appConfig.mode !== "live") return;

  const badge = $(".live-badge");
  const deadlineEl = $(".deadline strong");
  const settleBtn = $("#settle-button");
  const settleCaption = $(".settle-caption");
  const statusTitle = $("#bid-status strong");
  const statusDetail = $("#bid-status small");
  const deadlinePassed = Math.floor(Date.now() / 1000) >= liveState.biddingDeadline;

  updateSealedCount(liveState.submittedCount);
  if (deadlineEl) {
    deadlineEl.textContent = liveState.phase === 0 ? formatTimeRemaining(liveState.biddingDeadline) : "Closed";
  }

  if (liveState.phase === 0) {
    if (badge) badge.innerHTML = "<i></i> OPEN";
    if (walletAddress && !liveState.isMember) {
      $("#bid-form").classList.add("hidden");
      $("#submitted-state").classList.add("hidden");
      statusTitle.textContent = "Read-only wallet";
      statusDetail.textContent = "Connected address is not in this cycle's member allowlist.";
    } else if (walletAddress && liveState.hasSubmitted) {
      $("#bid-form").classList.add("hidden");
      $("#submitted-state").classList.remove("hidden");
      $("#bid-status").classList.add("bid-status-submitted");
      statusTitle.textContent = "Encrypted bid recorded on-chain";
      statusDetail.textContent = "Your ciphertext is stored on BNB Testnet; losing offers stay private.";
    } else {
      $("#bid-form").classList.remove("hidden");
      $("#submitted-state").classList.add("hidden");
      statusTitle.textContent = "Encrypted with Zama FHE";
      statusDetail.textContent = "Your bid is encrypted in your browser before reaching BNB Testnet.";
    }

    const canCloseEarly = liveState.isOrganizer && liveState.submittedCount >= liveState.minBidsToClose;
    const canCloseNow = Boolean(walletAddress) && (deadlinePassed || canCloseEarly);
    settleBtn.disabled = !canCloseNow;
    settleBtn.innerHTML = "Close bidding <span>→</span>";
    settleCaption.textContent = deadlinePassed
      ? "Deadline reached — anyone can close bidding"
      : `Organizer can close after ${liveState.minBidsToClose} bids, or anyone after deadline`;
    return;
  }

  $("#bid-form").classList.add("hidden");
  $("#submitted-state").classList.add("hidden");

  if (liveState.phase === 1) {
    if (badge) badge.innerHTML = "<i></i> AWAITING REVEAL";
    statusTitle.textContent = "Bidding closed — awaiting KMS proof";
    statusDetail.textContent = "Only the winning discount and winner address are marked publicly decryptable.";
    settleBtn.disabled = !walletAddress;
    settleBtn.innerHTML = "Decrypt & reveal winner <span>→</span>";
    settleCaption.textContent = "Requests public decryption via Zama KMS and verifies on-chain";
    return;
  }

  if (badge) badge.innerHTML = "<i></i> REVEALED";
  const hasWinner = Boolean(liveState.winner);
  statusTitle.textContent = hasWinner ? "Cycle result verified on-chain" : "No valid bids submitted";
  statusDetail.textContent = hasWinner
    ? `Winner: ${shortAddress(liveState.winner)} · ${liveState.winningDiscountBps} bps`
    : "All bids were empty or outside the valid 1–2,000 bps range.";
  settleBtn.disabled = true;
  settleBtn.innerHTML = "Result revealed <span>✓</span>";
  settleCaption.textContent = `Verified by Zama KMS · ${shortAddress(appConfig.contractAddress)}`;
}

async function refreshLiveState() {
  if (appConfig.mode !== "live" || !chainClient) return;
  try {
    liveState = await chainClient.readCycleState(appConfig, walletAddress);
    updateLiveUI();
  } catch (error) {
    console.error("Failed to read on-chain cycle state", error);
    notify("Could not read contract state from BNB Chain RPC.");
  }
}

function showResultModal({ avatarText, winnerLabel, discountBps, payoutCents, creditCents, note }) {
  $("#winner-avatar").textContent = avatarText;
  $("#winner-name").textContent = winnerLabel;
  $("#winner-payout").textContent =
    typeof payoutCents === "number" ? formatMoney(payoutCents) : `${(discountBps / 100).toFixed(2)}% discount`;
  $("#member-credit").textContent =
    typeof creditCents === "number" ? formatMoney(creditCents) : `${discountBps} bps`;
  $(".result-note").textContent = note;
  $("#result-dialog").showModal();
}

$("#bid-rate").addEventListener("input", (event) => {
  const value = Number(event.target.value);
  $("#discount-estimate").textContent =
    Number.isInteger(value) && value > 0
      ? `${value} bps = ${(value / 100).toFixed(2)}%`
      : "Enter a whole-number offer";
});

$("#bid-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const bidBps = Number($("#bid-rate").value);

  if (appConfig.mode === "live" && chainClient) {
    if (!walletAddress) {
      notify("Connect your wallet first to submit an encrypted bid.");
      return;
    }
    if (!Number.isInteger(bidBps) || bidBps < 1 || bidBps > 2000) {
      notify("Enter a whole-number discount from 1 to 2000 basis points.");
      return;
    }
    const submitButton = $("#submit-bid");
    submitButton.disabled = true;
    submitButton.innerHTML = "Encrypting & sending…";
    try {
      const { hash } = await chainClient.encryptAndSubmitBid(
        appConfig,
        window.ethereum,
        walletAddress,
        bidBps,
      );
      setReceiptText(`Tx confirmed · ${shortAddress(hash)}`);
      $("#bid-form").classList.add("hidden");
      $("#submitted-state").classList.remove("hidden");
      $("#activity-list").prepend(createActivityRow({
        symbol: "⌑",
        symbolClass: "activity-lock",
        title: "Encrypted bid submitted",
        description: `BNB Testnet · ${shortAddress(hash)}`,
        amount: "••••••",
        time: "Just now",
      }));
      notify("Encrypted bid confirmed on BNB Testnet.");
      await refreshLiveState();
    } catch (error) {
      console.error("Encrypted bid failed", error);
      notify(error?.shortMessage || error?.message || "Could not submit encrypted bid.");
    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = "Seal my offer <span>↗</span>";
    }
    return;
  }

  try {
    round = submitDemoBid(round, {
      id: walletAddress ? `wallet-${walletAddress.toLowerCase()}` : "member-3",
      name: walletAddress ? `You · ${shortAddress(walletAddress)}` : "Samira K.",
      bidBps,
    });
    const receipt = new Uint8Array(8);
    window.crypto.getRandomValues(receipt);
    const receiptId = Array.from(receipt, (byte) => byte.toString(16).padStart(2, "0")).join("");
    setReceiptText(`Local demo receipt · 0x${receiptId}`);
    $("#bid-form").classList.add("hidden");
    $("#submitted-state").classList.remove("hidden");
    $("#bid-status").classList.add("bid-status-submitted");
    $("#bid-status strong").textContent = "Only this demo shows your offer";
    $("#bid-status small").textContent =
      "This prototype stores your entered rate in this browser only; no ciphertext is created.";
    updateSealedCount();
    $("#activity-list").prepend(createActivityRow({
      symbol: "⌑",
      symbolClass: "activity-lock",
      title: "Demo bid saved locally",
      description: "Cycle 07 · No ciphertext sent",
      amount: "••••••",
      time: "Just now",
    }));
    notify("Demo offer added. It has not been encrypted or sent anywhere.");
  } catch (error) {
    notify(error.message);
  }
});

$("#settle-button").addEventListener("click", async () => {
  if (appConfig.mode === "live" && chainClient && liveState) {
    if (!walletAddress) {
      notify("Connect your wallet to continue.");
      return;
    }
    const button = $("#settle-button");
    button.disabled = true;
    try {
      if (liveState.phase === 0) {
        button.innerHTML = "Closing bidding…";
        const { hash } = await chainClient.closeBiddingOnChain(appConfig, window.ethereum, walletAddress);
        $("#activity-list").prepend(createActivityRow({
          symbol: "⌑",
          symbolClass: "activity-lock",
          title: "Bidding closed on-chain",
          description: `BNB Testnet · ${shortAddress(hash)}`,
          amount: "Pending KMS",
          time: "Just now",
        }));
        notify("Bidding closed. Ready for KMS public decryption.");
        await refreshLiveState();
      } else if (liveState.phase === 1) {
        button.innerHTML = "Decrypting via Zama KMS…";
        const result = await chainClient.decryptAndRevealOnChain(appConfig, window.ethereum, walletAddress);
        const grossPotCents = CONTRIBUTION_CENTS * MEMBER_COUNT;
        const discountCents = Math.round((grossPotCents * result.winningDiscountBps) / 10_000);
        showResultModal({
          avatarText: result.winner ? result.winner.slice(2, 4).toUpperCase() : "--",
          winnerLabel: result.winner ? shortAddress(result.winner) : "No valid bids",
          discountBps: result.winningDiscountBps,
          payoutCents: result.winner ? grossPotCents - discountCents : 0,
          creditCents: result.winner ? Math.round(discountCents / (MEMBER_COUNT - 1)) : 0,
          note: `Verified on BNB Testnet (${shortAddress(result.hash)}). Only the winning discount and winner were decrypted.`,
        });
        $("#activity-list").prepend(createActivityRow({
          symbol: "✓",
          symbolClass: "activity-paid",
          title: "Winning result revealed",
          description: result.winner
            ? `${shortAddress(result.winner)} · ${result.winningDiscountBps} bps`
            : "No valid bids",
          amount: `${result.winningDiscountBps} bps`,
          time: "Just now",
        }));
        await refreshLiveState();
      }
    } catch (error) {
      console.error("On-chain action failed", error);
      notify(error?.shortMessage || error?.message || "Transaction failed.");
      await refreshLiveState();
    }
    return;
  }

  try {
    round = settleDemoRound(round);
    const result = round.result;
    showResultModal({
      avatarText: result.winnerName === "Leo M." ? "LM" : result.winnerName === "Amina K." ? "AK" : "SK",
      winnerLabel: result.winnerName,
      discountBps: 0,
      payoutCents: result.payoutCents,
      creditCents: result.memberCreditCents,
      note: "Simulation only. No bids were encrypted and no transaction was sent.",
    });
    $("#settle-button").disabled = true;
    $("#settle-button").innerHTML = "Cycle simulated <span>✓</span>";
    $("#bid-form").classList.add("hidden");
    $("#submitted-state").classList.add("hidden");
    $("#bid-status strong").textContent = "Demo cycle settled";
    $("#bid-status small").textContent =
      "The result above is simulated locally. Losing rates are not shown in this interface.";
    $("#activity-list").prepend(createActivityRow({
      symbol: "✓",
      symbolClass: "activity-paid",
      title: "Demo cycle settled",
      description: `${result.winnerName} · local simulation only`,
      amount: formatMoney(result.payoutCents),
      time: "Just now",
    }));
  } catch (error) {
    notify(error.message);
  }
});

$("#connect-wallet").addEventListener("click", async () => {
  if (!window.ethereum?.request) {
    notify("No EVM wallet found. Install a browser wallet to connect.");
    return;
  }
  try {
    const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
    if (!address) {
      notify("No account was shared.");
      return;
    }
    walletAddress = address;
    $("#connect-wallet").innerHTML = `${shortAddress(address)} <span>✓</span>`;

    if (appConfig.mode === "live" && chainClient) {
      try {
        await chainClient.ensureTargetChain(window.ethereum, appConfig);
        notify(`Connected on ${appConfig.chainName}.`);
      } catch (switchError) {
        console.warn("Chain switch declined or failed", switchError);
        notify(`Connected, but switch your wallet to ${appConfig.chainName} (ID ${appConfig.chainId}) to transact.`);
      }
      await refreshLiveState();
    } else {
      notify("Wallet connected for account display only. Configure BLINDCIRCLE_CONTRACT_ADDRESS for live mode.");
    }
  } catch (error) {
    if (error?.code === 4001) {
      notify("Wallet connection was declined.");
      return;
    }
    console.error("Wallet connection failed", error);
    notify("Could not connect the wallet. Check the wallet and try again.");
  }
});

$("#dialog-close").addEventListener("click", () => $("#result-dialog").close());
$("#dialog-done").addEventListener("click", () => $("#result-dialog").close());
$("#result-dialog").addEventListener("click", (event) => {
  if (event.target === $("#result-dialog")) $("#result-dialog").close();
});
$(".alert-close").addEventListener("click", () => $(".demo-alert").remove());

$("#invite-button").addEventListener("click", () => {
  if (appConfig.mode === "live" && liveState) {
    notify(`Members are fixed at deployment (${liveState.memberCount} addresses on ${shortAddress(appConfig.contractAddress)}).`);
  } else {
    notify("Invites will be enabled when circle membership is connected to a live factory contract.");
  }
});
$("#cycle-details").addEventListener("click", () => {
  if (appConfig.mode === "live" && liveState) {
    notify(
      `Cycle ${liveState.cycleId} · Organizer ${shortAddress(liveState.organizer)} · Contract ${shortAddress(appConfig.contractAddress)}`,
    );
  } else {
    notify("Cycle 07 is a local preview. Live round timing will come from the deployed contract.");
  }
});
$("#all-members").addEventListener("click", () => {
  if (appConfig.mode === "live" && liveState) {
    notify(`${liveState.memberCount} fixed members · ${liveState.submittedCount} bids submitted so far.`);
  } else {
    notify("Showing a preview of the circle roster.");
  }
});

async function initConfig() {
  try {
    const response = await fetch("/api/config");
    if (!response.ok) return;
    appConfig = await response.json();
  } catch (error) {
    console.warn("Could not fetch runtime config; staying in demo mode", error);
    return;
  }

  if (appConfig.mode !== "live") return;

  $(".network-pill").innerHTML = `<span class="chain-dot"></span> ${appConfig.chainName} · live`;
  const alertEl = $(".demo-alert span:nth-child(2)");
  if (alertEl) {
    alertEl.innerHTML =
      `<strong>Live testnet contract</strong> — bids are encrypted client-side with Zama FHE and sent to ${shortAddress(appConfig.contractAddress)} on chain ${appConfig.chainId}. No real funds are custodied.`;
  }

  try {
    chainClient = await import("/vendor/chain-client.js");
    await refreshLiveState();
  } catch (error) {
    console.error("Failed to load Zama chain client", error);
    notify("Live chain bundle failed to load. Run npm run build and redeploy.");
  }
}

initConfig();

fetch("/api/health")
  .then(async (response) => ({ response, body: await response.json() }))
  .then(({ response, body }) => {
    const status = $("#neon-status");
    if (response.ok && body.status === "connected") {
      status.classList.add("is-connected");
      status.innerHTML = "<span></span> Neon · connected";
    } else {
      status.innerHTML = "<span></span> Neon · not configured";
    }
  })
  .catch((error) => {
    console.warn("Could not check Neon status", error);
    $("#neon-status").innerHTML = "<span></span> Neon · unavailable";
  });
