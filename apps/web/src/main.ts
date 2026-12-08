import { curveMark } from "./views/marks";
import "./style.css";
import { quoteBelief } from "./quote";
import { sendTransaction } from "./wallet";
import { header } from "./views/header";
import { marketList } from "./views/marketList";
import { marketPage } from "./views/marketPage";
import { portfolio } from "./views/portfolio";
import { createPage } from "./views/createPage";
import { RPC, PROGRAM, local, chain, FAUCET_MINT, REPO_URL } from "./config";
import { faucetInstructions, faucetKeyPair } from "./faucet";
import { rpc, accounts, bytes } from "./rpc";
import {
  esc,
  money,
  units,
  tokenUnits,
  explorer,
  fdv,
  short,
  date,
  state,
} from "./format";
import * as sdk from "@debut/sdk";
import {
  address,
  createNoopSigner,
  type Address,
  type Instruction,
} from "@solana/kit";

export type Entry = { address: Address; market: sdk.Market; opening?: number };
export type Wallet = {
  name: string;
  chains: string[];
  accounts: { address: string; chains: string[] }[];
  features: Record<string, any>;
};
let wallets: Wallet[] = [],
  wallet: Wallet | undefined,
  account: Wallet["accounts"][number] | undefined;
let entries: Entry[] = [],
  selected: Entry | undefined,
  positions: { address: Address; data: sdk.Position }[] = [],
  deposits: { address: Address; data: sdk.LpDeposit }[] = [];
let view = "markets",
  status = "Loading markets...",
  error = "",
  mode = "belief",
  low = 300,
  high = 800,
  confidence = 80,
  budget = 50,
  centre = 500,
  width = 0.8,
  quote: sdk.TradeQuote | sdk.BudgetQuote | null = null,
  quoteError = "",
  timer: number | undefined;
const app = document.querySelector<HTMLDivElement>("#app")!;
let refreshVersion = 0;
async function refresh() {
  const version = ++refreshVersion;
  const owner = account?.address;
  try {
    const [rows, portfolioRows] = await Promise.all([
      accounts(sdk.ACCOUNT.Market),
      owner
        ? Promise.all([
            accounts(sdk.ACCOUNT.Position),
            accounts(sdk.ACCOUNT.LpDeposit),
          ])
        : Promise.resolve(undefined),
    ]);
    const updated: Entry[] = await Promise.all(
      rows.map(async (r: any) => {
        const market = sdk.decodeMarket(bytes(r.account.data[0]));
        let opening: number | undefined;
        try {
          const d = await sdk.depositPda(address(r.pubkey), 0n, PROGRAM);
          const info = await rpc("getAccountInfo", [
            d,
            { encoding: "base64", commitment: "confirmed" },
          ]);
          if (info.value)
            opening = sdk.impliedMedianFdv(
              sdk.decodeDeposit(bytes(info.value.data[0])),
            );
        } catch {}
        return { address: address(r.pubkey), market, opening };
      }),
    );
    if (version !== refreshVersion) return;
    entries = updated.sort((a, b) =>
      Number(b.market.tradingEnd - a.market.tradingEnd),
    );
    if (owner && account?.address === owner && portfolioRows) {
      positions = portfolioRows[0]
        .map((x: any) => ({
          address: address(x.pubkey),
          data: sdk.decodePosition(bytes(x.account.data[0])),
        }))
        .filter((x: any) => x.data.owner === owner);
      deposits = portfolioRows[1]
        .map((x: any) => ({
          address: address(x.pubkey),
          data: sdk.decodeDeposit(bytes(x.account.data[0])),
        }))
        .filter((x: any) => x.data.owner === owner);
    }
    status = entries.length ? "" : "No markets found on this network yet.";
    error = "";
    route(true);
  } catch (e) {
    if (version !== refreshVersion) return;
    error = `Could not load markets. ${friendly(e)}`;
    status = "";
    render(true);
  }
}
async function loadPortfolio() {
  if (!account) return;
  const [p, d] = await Promise.all([
    accounts(sdk.ACCOUNT.Position),
    accounts(sdk.ACCOUNT.LpDeposit),
  ]);
  positions = p
    .map((x: any) => ({
      address: address(x.pubkey),
      data: sdk.decodePosition(bytes(x.account.data[0])),
    }))
    .filter((x: any) => x.data.owner === account!.address);
  deposits = d
    .map((x: any) => ({
      address: address(x.pubkey),
      data: sdk.decodeDeposit(bytes(x.account.data[0])),
    }))
    .filter((x: any) => x.data.owner === account!.address);
}
function friendly(e: unknown) {
  const text = String(e);
  const info = sdk.debutError(text);
  if (info?.name === "CollateralAboveLimit")
    return "The market moved. Here is a fresh quote.";
  if (info?.name === "TradingClosed") return "Trading has closed.";
  if (info?.name === "StaleOracle")
    return "The settlement price is out of date. Try again later.";
  return info?.msg || text.replace(/^Error: /, "");
}
function calculate() {
  quote = null;
  quoteError = "";
  if (!selected) return;
  try {
    quote = quoteBelief(selected.market, {
      low,
      high,
      confidence,
      budget,
      centre,
      width,
      mode,
    });
    if (!quote)
      quoteError =
        "The market already agrees with your belief, or this budget is too small.";
  } catch (e) {
    quoteError = friendly(e);
  }
}
function scheduleQuote() {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    calculate();
    render(false, true);
  }, 350);
}
async function createMarket(event: Event) {
  event.preventDefault();
  if (!account) {
    await connect();
    return;
  }
  try {
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) || "");
    const numeric = (name: string) => Number(value(name));
    const mint = address(value("mint"));
    const mintInfo = await rpc("getAccountInfo", [
      mint,
      { encoding: "base64", commitment: "confirmed" },
    ]);
    if (!mintInfo.value) throw new Error("Collateral mint was not found.");
    const mintData = bytes(mintInfo.value.data[0]);
    if (mintData.length < 82 || mintInfo.value.owner !== sdk.TOKEN_PROGRAM_ID)
      throw new Error("Enter a valid SPL token mint.");
    const decimals = mintData[44];
    const owner = createNoopSigner(address(account.address));
    const end = BigInt(Math.floor(new Date(value("end")).getTime() / 1000)),
      settle = BigInt(Math.floor(new Date(value("settle")).getTime() / 1000));
    if (end <= BigInt(Math.floor(Date.now() / 1000)) || settle <= end)
      throw new Error(
        "Choose future dates with settlement after trading closes.",
      );
    if (end > settle - BigInt(numeric("window")))
      throw new Error(
        "Trading must close before the observation window starts.",
      );
    if (numeric("floor") > numeric("sigma"))
      throw new Error(
        "The narrowest curve must be no wider than the opening curve.",
      );
    const args = {
      id: BigInt(Date.now()),
      label: sdk.label(value("label")),
      mu: sdk.fdvToX(numeric("median")),
      sigma: sdk.fromNumber(numeric("sigma")),
      sigmaFloor: sdk.fromNumber(numeric("floor")),
      backing: tokenUnits(numeric("backing"), decimals),
      feeBps: numeric("fee"),
      tradingEnd: end,
      settleTime: settle,
      window: BigInt(numeric("window")),
      spacing: BigInt(numeric("spacing")),
      grace: BigInt(numeric("grace")),
      minSamples: numeric("samples"),
    };
    const built = await sdk.ix.createMarket({
      creator: owner,
      collateralMint: mint,
      creatorCollateral: await sdk.associatedTokenAddress(owner.address, mint),
      args,
      programId: PROGRAM,
    });
    if (
      !(await review(
        "Create market",
        `<p>Lock ${money(numeric("backing"))} USDC as backing until settlement.</p>`,
      ))
    )
      return;
    await send(built.instruction);
    await refresh();
    location.hash = "markets";
  } catch (e) {
    showError(e);
  }
}
export function getViewContext() {
  return {
    view,
    account,
    entries,
    error,
    status,
    selected,
    positions,
    deposits,
    low,
    high,
    confidence,
    quote,
    mode,
    centre,
    width,
    budget,
    quoteError,
    canUndo,
  };
}
export type ViewContext = ReturnType<typeof getViewContext>;
function render(preserveInputs = false, keepTyping = false) {
  const typing =
    keepTyping &&
    document.activeElement instanceof HTMLInputElement &&
    document.activeElement.dataset.field &&
    app.contains(document.activeElement)
      ? document.activeElement
      : null;
  const saved = preserveInputs
    ? Array.from(
        app.querySelectorAll<HTMLInputElement>("form[id] input[name]"),
        (input) => ({
          form: input.form!.id,
          name: input.name,
          value: input.value,
        }),
      )
    : [];
  const active =
    preserveInputs &&
    document.activeElement instanceof HTMLInputElement &&
    app.contains(document.activeElement)
      ? document.activeElement
      : null;
  const activeField = active?.dataset.field;
  const activeForm = active?.form?.id;
  const activeName = active?.name;
  const ctx = getViewContext();
  document.title =
    view === "market" && selected
      ? `${sdk.labelText(selected.market.label)} | Debut`
      : view === "portfolio"
        ? "Portfolio | Debut"
        : view === "create"
          ? "Create a market | Debut"
          : "Markets | Debut";
  app.innerHTML =
    header(ctx) +
    (view === "portfolio"
      ? portfolio(ctx)
      : view === "create"
        ? createPage(ctx)
        : view === "market"
          ? marketPage(ctx)
          : marketList(ctx)) +
    `<footer><span class="brand">${curveMark()} debut<span class="brand-dot">.</span></span><span>One market. Every possibility.</span><span class="footer-links"><a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">Source on GitHub <b>↗</b></a><a href="https://solana.com" target="_blank" rel="noopener noreferrer">Built on Solana <b>↗</b></a></span></footer>`;
  if (typing)
    app
      .querySelector(`[data-field="${typing.dataset.field}"]`)
      ?.replaceWith(typing);
  bind();
  if (typing?.isConnected) {
    const [a, b] = [typing.selectionStart, typing.selectionEnd];
    typing.focus({ preventScroll: true });
    try {
      if (a !== null && b !== null) typing.setSelectionRange(a, b);
    } catch {}
  }
  for (const field of saved) {
    const input = Array.from(
      app.querySelectorAll<HTMLInputElement>("form[id] input[name]"),
    ).find((el) => el.form?.id === field.form && el.name === field.name);
    if (input) {
      input.value = field.value;
      if (field.form === "liquidity-form")
        input.dispatchEvent(new Event("input"));
    }
  }
  if (activeField)
    app
      .querySelector<HTMLInputElement>(`[data-field="${activeField}"]`)
      ?.focus({ preventScroll: true });
  else if (activeForm && activeName)
    Array.from(app.querySelectorAll<HTMLInputElement>("form[id] input[name]"))
      .find((el) => el.form?.id === activeForm && el.name === activeName)
      ?.focus({ preventScroll: true });
  if (view === "market" && selected) loadRecent(selected);
}
async function loadRecent(e: Entry) {
  const el = document.querySelector("#recent");
  if (!el) return;
  try {
    const rows = await accounts(sdk.ACCOUNT.Position);
    const list = rows
      .map((x: any) => sdk.decodePosition(bytes(x.account.data[0])))
      .filter((p: sdk.Position) => p.market === e.address)
      .sort((a: sdk.Position, b: sdk.Position) => Number(b.index - a.index))
      .slice(0, 5);
    if (el.isConnected)
      el.innerHTML = list.length
        ? list
            .map(
              (p: sdk.Position) =>
                `<div class="portfolio-row"><div><b>${short(p.owner)}</b><small>Trade #${p.index}</small></div><div><b>${fdv(sdk.impliedMedianFdv({ mu: p.gMu }))}</b><small>New median</small></div><div><b>${money(units(p.collateral, e.market.collateralDecimals))}</b><small>Collateral</small></div></div>`,
            )
            .join("")
        : `<div class="empty compact">${e.market.tradeCount > 0n ? `${e.market.tradeCount} ${e.market.tradeCount === 1n ? "trade" : "trades"}, positions claimed.` : "No trades yet."}</div>`;
  } catch {
    if (el.isConnected) el.textContent = "Unable to load recent trades.";
  }
}
function canUndo(p: sdk.Position, m: sdk.Market) {
  return (
    state(m) === "Open" &&
    m.tradeCount > 0n &&
    p.index === m.tradeCount - 1n &&
    p.gMu === m.mu &&
    p.gSigma === m.sigma &&
    p.k === m.k
  );
}
function bind() {
  document
    .querySelector<HTMLFormElement>("#create-form")
    ?.addEventListener("submit", createMarket);
  document
    .querySelector<HTMLFormElement>("#liquidity-form")
    ?.addEventListener("submit", addLiquidity);
  document
    .querySelector<HTMLFormElement>("#source-form")
    ?.addEventListener("submit", setSource);
  document
    .querySelector<HTMLInputElement>("#liquidity-form input")
    ?.addEventListener("input", (event) => {
      const amount = Number((event.target as HTMLInputElement).value);
      const el = document.querySelector("#shares-preview");
      if (el && selected) {
        const m = selected.market;
        const shares =
          amount > 0 && m.backing > 0n
            ? (tokenUnits(amount, m.collateralDecimals) * m.totalShares) /
              m.backing
            : 0n;
        el.textContent = `Estimated shares: ${units(shares, m.collateralDecimals).toFixed(m.collateralDecimals)}. Your share reflects the current curve.`;
      }
    });
  document
    .querySelectorAll<HTMLButtonElement>("[data-faucet]")
    .forEach((b) => (b.onclick = () => getTestUsdc(b)));
  document
    .querySelectorAll<HTMLButtonElement>("[data-undo]")
    .forEach((b) => (b.onclick = () => undo(b.dataset.undo!)));
  document.querySelectorAll<HTMLButtonElement>("[data-market]").forEach(
    (b) =>
      (b.onclick = () => {
        selected = entries.find((e) => e.address === b.dataset.market);
        if (!selected) return;
        const mid = sdk.impliedMedianFdv(selected.market) / 1e6;
        low = Math.max(1, Math.round(mid * 0.6));
        high = Math.round(mid * 1.6);
        centre = Math.round(mid);
        width = sdk.toNumber(selected.market.sigma);
        view = "market";
        location.hash = `market/${selected.address}`;
        calculate();
        render();
        window.scrollTo(0, 0);
      }),
  );
  document.querySelector<HTMLButtonElement>("#connect")!.onclick = () =>
    account ? accountMenu() : connect();
  document
    .querySelector<HTMLButtonElement>("#retry")
    ?.addEventListener("click", refresh);
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        mode = b.dataset.mode!;
        calculate();
        render();
      }),
  );
  document.querySelectorAll<HTMLInputElement>("[data-field]").forEach(
    (input) =>
      (input.oninput = () => {
        const n = Number(input.value);
        switch (input.dataset.field) {
          case "low":
            low = n;
            break;
          case "high":
            high = n;
            break;
          case "confidence":
            confidence = n;
            break;
          case "budget":
            budget = n;
            break;
          case "centre":
            centre = n;
            break;
          case "width":
            width = n;
            break;
        }
        scheduleQuote();
      }),
  );
  document
    .querySelector<HTMLAnchorElement>(".hero-cta")
    ?.addEventListener("click", (event) => {
      event.preventDefault();
      document
        .querySelector("#market-section")
        ?.scrollIntoView({ behavior: "smooth" });
    });
  document
    .querySelector<HTMLButtonElement>("#trade")
    ?.addEventListener("click", trade);
  document
    .querySelector<HTMLButtonElement>(".mobile-trade-button")
    ?.addEventListener("click", () => {
      document
        .querySelector(".trade-panel")
        ?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
          block: "start",
        });
    });
  const graph = document.querySelector<SVGElement>(".chart");
  if (graph && selected) {
    let dragging = false;
    const fractionAt = (event: PointerEvent) => {
      const rect = graph.getBoundingClientRect();
      const svgX = ((event.clientX - rect.left) / rect.width) * 720;
      return Math.max(0, Math.min(1, (svgX - 60) / 640));
    };
    const show = (event: PointerEvent) => {
      const t = fractionAt(event),
        lo = Number(graph.dataset.low),
        hi = Number(graph.dataset.high);
      const value = Math.exp(Math.log(lo) + Math.log(hi / lo) * t);
      const sigma = Number(graph.dataset.sigma),
        z = (Math.log(value) - Number(graph.dataset.mu)) / sigma;
      const density = Math.exp((-z * z) / 2) / (sigma * Math.sqrt(2 * Math.PI));
      const readout = graph.parentElement?.querySelector(".plot-readout");
      if (readout)
        readout.textContent = `${fdv(value)} valuation · market density ${density.toFixed(3)} per log valuation`;
    };
    const move = (event: PointerEvent) => {
      if (!selected) return;
      const rect = graph.getBoundingClientRect(),
        fraction = fractionAt(event);
      const lo = Number(graph.dataset.low),
        hi = Number(graph.dataset.high);
      centre = Math.max(
        1,
        Math.round(Math.exp(Math.log(lo) + fraction * Math.log(hi / lo)) / 1e6),
      );
      width = Math.max(
        sdk.toNumber(selected.market.sigmaFloor),
        Math.min(3, (3 * (event.clientY - rect.top)) / rect.height),
      );
      const marker = graph.querySelector<SVGElement>(".drag-marker");
      marker?.setAttribute("cx", String(60 + fraction * 640));
      marker?.setAttribute(
        "cy",
        String(
          Math.max(
            30,
            Math.min(216, ((event.clientY - rect.top) / rect.height) * 255),
          ),
        ),
      );
      marker?.setAttribute("visibility", "visible");
    };
    graph.addEventListener("pointerdown", (event) => {
      show(event);
      if (mode !== "advanced" || selected?.market.status !== 0) return;
      dragging = true;
      graph.setPointerCapture(event.pointerId);
      move(event);
    });
    graph.addEventListener("pointermove", (event) => {
      show(event);
      if (dragging) move(event);
    });
    graph.addEventListener("pointerup", (event) => {
      if (!dragging) return;
      move(event);
      dragging = false;
      calculate();
      render();
    });
    graph.addEventListener("pointercancel", () => {
      dragging = false;
    });
  }
  const payoffGraph = document.querySelector<SVGElement>(".payoff-chart");
  if (payoffGraph) {
    const show = (event: PointerEvent) => {
      const rect = payoffGraph.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 720;
      const t = Math.max(0, Math.min(1, (x - 65) / 630));
      const low = Number(payoffGraph.dataset.low),
        high = Number(payoffGraph.dataset.high);
      const value = Math.exp(Math.log(low) + Math.log(high / low) * t);
      const points = payoffGraph.dataset.pnl!.split(",").map(Number),
        at = t * (points.length - 1),
        i = Math.floor(at);
      const pnl =
        points[i] +
        (points[Math.min(i + 1, points.length - 1)] - points[i]) * (at - i);
      const out = payoffGraph.parentElement?.querySelector(".payoff-readout");
      if (out)
        out.textContent = `If it lands at ${fdv(value)}, you ${pnl < 0 ? "lose" : "make"} ${money(Math.abs(pnl))}.`;
    };
    payoffGraph.addEventListener("pointermove", show);
    payoffGraph.addEventListener("pointerdown", show);
  }
  document
    .querySelectorAll<HTMLButtonElement>("[data-claim-position]")
    .forEach((b) => (b.onclick = () => claim(b.dataset.claimPosition!, false)));
  document
    .querySelectorAll<HTMLButtonElement>("[data-claim-deposit]")
    .forEach((b) => (b.onclick = () => claim(b.dataset.claimDeposit!, true)));
}
function showError(e: unknown) {
  const el = document.querySelector("#action-error");
  if (el) el.innerHTML = `<div class="notice error">${esc(friendly(e))}</div>`;
}
function review(
  title: string,
  content: string,
  action = "Continue",
): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${content}<div class="sheet-actions"><button class="secondary" data-cancel>Cancel</button><button class="primary" data-accept>${esc(action)}</button></div></div>`;
    document.body.append(overlay);
    const close = (result: boolean) => {
      overlay.remove();
      resolve(result);
    };
    overlay.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick = () =>
      close(false);
    overlay.querySelector<HTMLButtonElement>("[data-accept]")!.onclick = () =>
      close(true);
    overlay.querySelector<HTMLButtonElement>("[data-accept]")!.focus();
  });
}
function notice(message: string, signature?: string) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `${esc(message)} ${signature ? `<a target="_blank" rel="noreferrer" href="${explorer("tx", signature)}">View transaction ↗</a>` : ""}`;
  document.body.append(el);
  if (signature) setTimeout(() => el.remove(), 15000);
}
function accountMenu() {
  if (!account) return;
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Wallet"><h2>${esc(wallet?.name ?? "Wallet")}</h2><p>Connected on ${local ? "localnet" : "devnet"}.</p><p class="wallet-address">${esc(account.address)}</p><div class="sheet-actions"><button class="secondary" data-cancel>Close</button><button class="secondary" data-switch>Switch wallet</button><button class="primary" data-disconnect>Disconnect</button></div></div>`;
  document.body.append(overlay);
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.remove();
  };
  overlay.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick = () =>
    overlay.remove();
  overlay.querySelector<HTMLButtonElement>("[data-disconnect]")!.onclick =
    async () => {
      overlay.remove();
      await disconnect();
    };
  overlay.querySelector<HTMLButtonElement>("[data-switch]")!.onclick =
    async () => {
      overlay.remove();
      await disconnect();
      await connect();
    };
}
async function disconnect() {
  try {
    await wallet?.features["standard:disconnect"]?.disconnect();
  } catch {}
  wallet = undefined;
  account = undefined;
  positions = [];
  deposits = [];
  render();
}
async function connect() {
  try {
    const available = wallets.filter(
      (w) =>
        w.chains?.includes(chain) &&
        w.features["standard:connect"] &&
        w.features["solana:signAndSendTransaction"],
    );
    if (!available.length)
      throw new Error(
        `No wallet found for ${local ? "localnet" : "devnet"}. Install or switch your Solana wallet.`,
      );
    const choice = await new Promise<Wallet | undefined>((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "overlay";
      overlay.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Choose a wallet"><h2>Choose a wallet</h2><p>Select a wallet for ${local ? "localnet" : "devnet"}.</p><div class="wallet-choices">${available.map((w, i) => `<button data-wallet="${i}">${esc(w.name)} <span>↗</span></button>`).join("")}</div><button class="secondary" data-cancel>Cancel</button></div>`;
      document.body.append(overlay);
      overlay.querySelectorAll<HTMLButtonElement>("[data-wallet]").forEach(
        (button) =>
          (button.onclick = () => {
            overlay.remove();
            resolve(available[Number(button.dataset.wallet)]);
          }),
      );
      overlay.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick =
        () => {
          overlay.remove();
          resolve(undefined);
        };
    });
    if (!choice) return;
    const result = await choice.features["standard:connect"].connect();
    const chosen = result.accounts.find((a: Wallet["accounts"][number]) =>
      a.chains.includes(chain),
    );
    if (!chosen) throw new Error("The wallet has no account for this network.");
    wallet = choice;
    account = chosen;
    await loadPortfolio();
    render();
  } catch (e) {
    notice(friendly(e));
  }
}
async function send(instruction: Instruction) {
  if (!wallet || !account) throw new Error("Connect your wallet first.");
  return sendTransaction(instruction, wallet, account, notice);
}
async function getTestUsdc(button: HTMLButtonElement) {
  if (!wallet || !account || !FAUCET_MINT) return;
  button.disabled = true;
  try {
    await sendTransaction(
      await faucetInstructions(address(FAUCET_MINT), address(account.address)),
      wallet,
      account,
      notice,
      await faucetKeyPair(),
    );
    notice("1,000 test USDC added to your wallet.");
  } catch (e) {
    notice(
      `${(e as Error).message} Make sure the wallet has a little devnet SOL for fees.`,
    );
  } finally {
    button.disabled = false;
  }
}
async function trade() {
  if (!account) {
    await connect();
    return;
  }
  if (!selected || !quote) return;
  try {
    const entry = selected;
    const fresh = async () => {
      const result = await rpc("getAccountInfo", [
        entry.address,
        { encoding: "base64", commitment: "confirmed" },
      ]);
      if (!result.value) throw new Error("Market no longer exists.");
      if (selected?.address !== entry.address)
        throw new Error(
          "The selected market changed. Please review your trade again.",
        );
      entry.market = sdk.decodeMarket(bytes(result.value.data[0]));
      selected.market = entry.market;
      calculate();
      if (!quote) throw new Error(quoteError);
      return quote as sdk.TradeQuote;
    };
    let q = await fresh();
    for (;;) {
      const d = entry.market.collateralDecimals;
      const belief = sdk.curveFromBelief({
        lowUsd: low * 1e6,
        highUsd: high * 1e6,
        confidence: confidence / 100,
      });
      const expected = sdk.expectedProfit(q, belief, d) / 10 ** d;
      if (
        !(await review(
          "Review your trade",
          `<div class="review-lines"><div><span>Collateral locked</span><b>${money(units(q.collateral, d))}</b></div><div><span>Fee</span><b>${money(units(q.fee, d))}</b></div><div><span>Total to post</span><b>${money(units(q.total, d))} USDC</b></div><div><span>Expected profit if you're right</span><b>${money(expected)}</b></div></div><p>Collateral is locked until settlement. Your payoff depends on the final valuation.</p>`,
          "Sign trade",
        ))
      )
        return;
      const previous = q;
      q = await fresh();
      if (
        q.total === previous.total &&
        q.xHat === previous.xHat &&
        q.to.mu === previous.to.mu &&
        q.to.sigma === previous.to.sigma &&
        q.from.mu === previous.from.mu &&
        q.from.sigma === previous.from.sigma &&
        q.from.k === previous.from.k
      )
        break;
      notice("The market moved. Review the updated quote.");
    }
    const signer = createNoopSigner(address(account.address));
    const { instruction } = await sdk.ix.trade({
      market: entry.address,
      collateralMint: entry.market.collateralMint,
      trader: signer,
      traderCollateral: await sdk.associatedTokenAddress(
        signer.address,
        entry.market.collateralMint,
      ),
      tradeIndex: entry.market.tradeCount,
      programId: PROGRAM,
      args: {
        mu: q.to.mu,
        sigma: q.to.sigma,
        xHat: q.xHat,
        maxCollateral: q.collateral,
      },
    });
    await send(instruction);
    await refresh();
  } catch (e) {
    if (sdk.debutError(String(e))?.name === "CollateralAboveLimit")
      await refresh();
    showError(e);
  }
}
async function claim(id: string, lp: boolean) {
  try {
    if (!account) throw new Error("Connect your wallet first.");
    const item = lp
      ? deposits.find((x) => x.address === id)
      : positions.find((x) => x.address === id);
    if (!item) throw new Error("Position not found.");
    const e = entries.find((x) => x.address === item.data.market);
    if (!e) throw new Error("Market not found.");
    const owner = createNoopSigner(address(account.address));
    const common = {
      market: e.address,
      collateralMint: e.market.collateralMint,
      owner,
      ownerCollateral: await sdk.associatedTokenAddress(
        owner.address,
        e.market.collateralMint,
      ),
      programId: PROGRAM,
    };
    const instruction = lp
      ? await sdk.ix.claimLp({ ...common, deposit: address(id) })
      : await sdk.ix.claimPosition({ ...common, position: address(id) });
    await send(instruction);
    await refresh();
  } catch (e) {
    showError(e);
  }
}
function register(...ws: Wallet[]) {
  for (const w of ws) if (!wallets.includes(w)) wallets.push(w);
  return () => {
    wallets = wallets.filter((w) => !ws.includes(w));
  };
}
async function latestMarket(entry: Entry) {
  const result = await rpc("getAccountInfo", [
    entry.address,
    { encoding: "base64", commitment: "confirmed" },
  ]);
  if (!result.value) throw new Error("Market no longer exists.");
  entry.market = sdk.decodeMarket(bytes(result.value.data[0]));
  return entry.market;
}
async function undo(id: string) {
  try {
    if (!account) throw new Error("Connect your wallet first.");
    const p = positions.find((x) => x.address === id);
    const entry = p && entries.find((x) => x.address === p.data.market);
    if (!p || !entry) throw new Error("Position not found.");
    let market = await latestMarket(entry);
    if (!canUndo(p.data, market))
      throw new Error("This trade can no longer be undone.");
    if (
      !(await review(
        "Undo trade",
        `<p>Refund ${money(units(p.data.collateral, market.collateralDecimals))} of collateral. The fee stays with liquidity providers.</p>`,
        "Undo trade",
      ))
    )
      return;
    market = await latestMarket(entry);
    if (!canUndo(p.data, market))
      throw new Error(
        "The market changed. This trade can no longer be undone.",
      );
    const trader = createNoopSigner(address(account.address));
    await send(
      await sdk.ix.undoTrade({
        market: entry.address,
        collateralMint: market.collateralMint,
        trader,
        traderCollateral: await sdk.associatedTokenAddress(
          trader.address,
          market.collateralMint,
        ),
        position: p.address,
        programId: PROGRAM,
      }),
    );
    await refresh();
  } catch (e) {
    showError(e);
  }
}
async function addLiquidity(event: Event) {
  event.preventDefault();
  if (!account) {
    await connect();
    return;
  }
  try {
    if (!selected) return;
    const entry = selected;
    const form = event.currentTarget as HTMLFormElement;
    const amount = tokenUnits(
      Number(new FormData(form).get("amount")),
      entry.market.collateralDecimals,
    );
    if (amount <= 0n) throw new Error("Enter a positive amount.");
    let market = await latestMarket(entry);
    if (state(market) !== "Open") throw new Error("Trading has closed.");
    const shares = (amount * market.totalShares) / market.backing;
    const curve = { mu: market.mu, sigma: market.sigma, k: market.k };
    if (shares === 0n)
      throw new Error("Amount is too small to receive shares.");
    if (
      !(await review(
        "Add liquidity",
        `<p>Deposit ${money(units(amount, market.collateralDecimals))} USDC for approximately ${units(shares, market.collateralDecimals).toFixed(market.collateralDecimals)} shares. You keep a slice of the current curve. Funds are locked until settlement.</p>`,
        "Sign deposit",
      ))
    )
      return;
    market = await latestMarket(entry);
    if (state(market) !== "Open") throw new Error("Trading has closed.");
    if (
      (amount * market.totalShares) / market.backing !== shares ||
      market.mu !== curve.mu ||
      market.sigma !== curve.sigma ||
      market.k !== curve.k
    )
      throw new Error("The market changed. Please review a fresh deposit.");
    const provider = createNoopSigner(address(account.address));
    const { instruction } = await sdk.ix.addLiquidity({
      market: entry.address,
      collateralMint: market.collateralMint,
      provider,
      providerCollateral: await sdk.associatedTokenAddress(
        provider.address,
        market.collateralMint,
      ),
      depositIndex: market.depositCount,
      amount,
      programId: PROGRAM,
    });
    await send(instruction);
    await refresh();
  } catch (e) {
    showError(e);
  }
}
async function setSource(event: Event) {
  event.preventDefault();
  try {
    if (!account || !selected)
      throw new Error("Connect the market creator wallet first.");
    const entry = selected,
      data = new FormData(event.currentTarget as HTMLFormElement);
    const pool = address(String(data.get("pool"))),
      mint = address(String(data.get("mint")));
    const market = await latestMarket(entry);
    if (
      market.creator !== account.address ||
      market.sourceSet ||
      Date.now() / 1000 >= Number(market.settleTime - market.window)
    )
      throw new Error("The source can no longer be registered.");
    const info = await rpc("getAccountInfo", [
      pool,
      { encoding: "base64", commitment: "confirmed" },
    ]);
    if (
      !info.value ||
      ![sdk.RAYDIUM_CPMM, sdk.RAYDIUM_CPMM_DEVNET].includes(info.value.owner)
    )
      throw new Error("This is not a Raydium CPMM pool.");
    const decoded = sdk.decodeRaydiumPool(bytes(info.value.data[0]));
    const other =
      decoded.token0Mint === mint
        ? decoded.token1Mint
        : decoded.token1Mint === mint
          ? decoded.token0Mint
          : undefined;
    if (
      !other ||
      (other !== market.collateralMint && other !== sdk.WSOL) ||
      mint === other
    )
      throw new Error(
        "The pool must pair the launch token with this market’s collateral or wrapped SOL.",
      );
    if (
      !(await review(
        "Register settlement source",
        `<p>Pool: ${esc(pool)}<br>Launch mint: ${esc(mint)}</p><p>The source cannot be changed once registered.</p>`,
        "Register source",
      ))
    )
      return;
    await send(
      sdk.ix.setSource({
        creator: createNoopSigner(address(account.address)),
        market: entry.address,
        poolState: pool,
        baseMint: mint,
        programId: PROGRAM,
      }),
    );
    await refresh();
  } catch (e) {
    showError(e);
  }
}
window.addEventListener("wallet-standard:register-wallet", ((
  event: CustomEvent,
) => {
  event.detail({ register });
}) as EventListener);
window.dispatchEvent(
  new CustomEvent("wallet-standard:app-ready", { detail: { register } }),
);
function route(preserveInputs = false) {
  const hash = location.hash.slice(1);
  if (hash === "portfolio") view = "portfolio";
  else if (hash === "create") view = "create";
  else if (hash.startsWith("market/")) {
    const next = entries.find((e) => e.address === hash.slice(7));
    const changed = next && next.address !== selected?.address;
    selected = next;
    view = "market";
    if (changed && next) {
      const mid = sdk.impliedMedianFdv(next.market) / 1e6;
      low = Math.max(1, Math.round(mid * 0.6));
      high = Math.max(low + 1, Math.round(mid * 1.6));
      centre = Math.max(1, Math.round(mid));
      width = sdk.toNumber(next.market.sigma);
    }
    if (selected) calculate();
  } else view = "markets";
  render(preserveInputs);
}
window.addEventListener("hashchange", () => {
  route();
  void refresh();
});
app.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>(
    "a[href^='#']",
  );
  if (link && link.hash === location.hash) {
    event.preventDefault();
    route();
    void refresh();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
window.setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 12000);
route();
void refresh();
