import {
  createDemoRound,
  settleDemoRound,
  submitDemoBid,
} from "./demo-engine.js";

const $ = (selector) => document.querySelector(selector);
let round = createDemoRound();
let walletAddress = "";
const toast = $("#toast");
let toastTimer;

function notify(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3200);
}

function formatMoney(cents) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function updateSealedCount() {
  $("#sealed-count").textContent = `${String(round.bids.length).padStart(2, "0")} sealed`;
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

$("#bid-rate").addEventListener("input", (event) => {
  const value = Number(event.target.value);
  $("#discount-estimate").textContent =
    Number.isInteger(value) && value > 0
      ? `${value} bps = ${(value / 100).toFixed(2)}%`
      : "Enter a whole-number offer";
});

$("#bid-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const bidBps = Number($("#bid-rate").value);
  try {
    round = submitDemoBid(round, {
      id: walletAddress ? `wallet-${walletAddress.toLowerCase()}` : "member-3",
      name: walletAddress ? `You · ${walletAddress.slice(0, 6)}…${walletAddress.slice(-4)}` : "Samira K.",
      bidBps,
    });
    const receipt = new Uint8Array(8);
    window.crypto.getRandomValues(receipt);
    const receiptId = Array.from(receipt, (byte) => byte.toString(16).padStart(2, "0")).join("");
    $("#receipt").textContent = `Local demo receipt · 0x${receiptId}`;
    $("#bid-form").classList.add("hidden");
    $("#submitted-state").classList.remove("hidden");
    $("#bid-status").classList.add("bid-status-submitted");
    $("#bid-status").querySelector("strong").textContent = "Only this demo shows your offer";
    $("#bid-status").querySelector("small").textContent =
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

$("#settle-button").addEventListener("click", () => {
  try {
    round = settleDemoRound(round);
    const result = round.result;
    $("#winner-name").textContent = result.winnerName;
    $("#winner-avatar").textContent =
      result.winnerName === "Leo M." ? "LM" : result.winnerName === "Amina K." ? "AK" : "SK";
    $("#winner-payout").textContent = formatMoney(result.payoutCents);
    $("#member-credit").textContent = formatMoney(result.memberCreditCents);
    $("#result-dialog").showModal();
    $("#settle-button").disabled = true;
    $("#settle-button").innerHTML = "Cycle simulated <span>✓</span>";
    $("#bid-form").classList.add("hidden");
    $("#submitted-state").classList.add("hidden");
    $("#bid-status").querySelector("strong").textContent = "Demo cycle settled";
    $("#bid-status").querySelector("small").textContent =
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
    notify("No EVM wallet found. Install a browser wallet to preview account connection.");
    return;
  }
  try {
    const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
    if (!address) {
      notify("No account was shared.");
      return;
    }
    walletAddress = address;
    $("#connect-wallet").innerHTML =
      `${address.slice(0, 6)}…${address.slice(-4)} <span>✓</span>`;
    notify("Wallet connected for account display only. No transaction was requested.");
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

for (const [id, message] of [
  ["invite-button", "Invites will be enabled when circle membership is connected to the live contract."],
  ["cycle-details", "Cycle 07 is a local preview. Live round timing will come from the deployed contract."],
  ["all-members", "Showing a preview of the circle roster."],
]) {
  $(`#${id}`).addEventListener("click", () => notify(message));
}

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
