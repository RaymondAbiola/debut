import { curveMark } from "./marks";
import { html } from "./html";
import * as sdk from "@debut/sdk";
import { FAUCET_MINT } from "../config";
import {
  esc,
  money,
  units,
  explorer,
  fdv,
  short,
  date,
  state,
} from "../format";
import type { ViewContext, Entry } from "../main";
import { marketList } from "./marketList";
import { chart, bracketOdds } from "./chart";
import { resultPanel, samplesPanel } from "./result";
import { payoff } from "./payoff";
export function marketPage(ctx: ViewContext) {
  const {
    selected,
    low,
    high,
    confidence,
    quote,
    mode,
    account,
    centre,
    width,
    budget,
    quoteError,
  } = ctx;
  if (!selected) return marketList(ctx);
  const e = selected,
    m = e.market;
  const odds =
    low > 0 && high > low
      ? sdk.impliedProbability(m, low * 1e6, high * 1e6)
      : 0;
  let ev = quote
    ? ("expectedProfit" in quote
        ? quote.expectedProfit
        : sdk.expectedProfit(
            quote,
            sdk.curveFromBelief({
              lowUsd: low * 1e6,
              highUsd: high * 1e6,
              confidence: confidence / 100,
            }),
            m.collateralDecimals,
          )) /
      10 ** m.collateralDecimals
    : 0;
  return html`<main class="detail">
    <a class="back" href="#markets">← All markets</a>
    <div class="detail-heading">
      <div>
        <div class="eyebrow">
          LAUNCH VALUATION
          <span class="badge ${state(m).toLowerCase()}"
            ><i></i>${state(m)}</span
          >
        </div>
        <h1>${esc(sdk.labelText(m.label))} <span>market</span></h1>
        <p>
          Where will ${esc(sdk.labelText(m.label))}'s valuation land one day
          after launch?
        </p>
      </div>
      <div class="median">
        <span
          >${m.status === 1 ? "SETTLED AT" : m.status === 2 ? "MARKET VOIDED" : "MARKET MEDIAN"}</span
        ><strong
          >${m.status === 1 ? fdv(sdk.xToFdv(m.outcome)) : m.status === 2 ? "Refunds open" : fdv(sdk.impliedMedianFdv(m))}</strong
        >${e.opening ? `<small>Opened at ${fdv(e.opening)}</small>` : ""}
      </div>
    </div>
    <div class="detail-grid">
      <div>
        <section class="panel chart-panel">
          <div class="section-head">
            <div>
              <div class="eyebrow">THE MARKET'S VIEW</div>
              <h2>Every outcome, one curve.</h2>
            </div>
            <div class="legend">
              <span><i></i> Market</span
              >${m.status === 0 ? '<span><i class="orange"></i> Your belief</span>' : ""}
              ${quote && m.status === 0 ? '<span><i class="purple"></i> After your trade</span>' : ""}
            </div>
          </div>
          ${chart(e, ctx)} ${bracketOdds(e, ctx)}
          ${m.status === 0 ? `<div class="odds"><span class="odds-icon">${curveMark(22)}</span><div><b>Market says ${Math.round(odds * 100)}%</b><br/><span>chance of landing between ${fdv(low * 1e6)} and ${fdv(high * 1e6)}</span></div></div>` : ""}
        </section>
        ${payoff(ctx)} ${m.status !== 0 ? samplesPanel(e) : ""}
        <section class="panel details-panel">
          <div class="section-head">
            <div>
              <div class="eyebrow">THE DETAILS</div>
              <h2>How this market settles</h2>
            </div>
          </div>
          <div class="facts">
            <div><span>Trading closes</span><b>${date(m.tradingEnd)}</b></div>
            <div><span>Settlement time</span><b>${date(m.settleTime)}</b></div>
            <div>
              <span>${m.status === 0 ? "Liquidity" : "Backing recorded"}</span
              ><b>${money(units(m.backing, m.collateralDecimals))}</b>
            </div>
            <div>
              <span>Trading fee</span><b>${m.feeBps / 100}% of collateral</b>
            </div>
            <div>
              <span>Source pool</span
              ><b
                >${m.sourceSet ? `<a target="_blank" rel="noreferrer" href="${explorer("address", m.pool)}">${short(m.pool)} ↗</a>` : "Not registered yet"}</b
              >
            </div>
            <div>
              <span>Settlement quote</span
              ><b
                >${m.sourceSet ? (m.quote === 0 ? "USDC" : "SOL") : "Pending"}</b
              >
            </div>
          </div>
          ${m.status === 0 ? `<div class="samples"><b>Observation samples</b><span>${m.samples.length ? `${m.samples.length} recorded` : "Samples appear here once observation begins."}</span></div>` : ""}
        </section>
        ${state(m) === "Open" ? `<section class="panel details-panel"><div class="eyebrow">SUPPORT THIS MARKET</div><h2>Add liquidity</h2><p class="hint">Your deposit keeps a slice of the current curve and earns a share of fees. Funds stay locked until settlement.</p><form id="liquidity-form"><div class="input"><span>$</span><input name="amount" aria-label="Liquidity amount in USDC" type="number" min="0.000001" step="any" placeholder="Amount in USDC" required></div><p class="hint" id="shares-preview">Enter an amount to see estimated shares.</p><button class="primary" type="submit">${account ? "Review deposit" : "Connect wallet"} ↗</button></form></section>` : ""}${account?.address === m.creator && !m.sourceSet && Date.now() / 1000 < Number(m.settleTime - m.window) ? `<section class="panel details-panel"><div class="eyebrow">CREATOR</div><h2>Register settlement source</h2><p class="hint">Use a Raydium CPMM pool paired with this market's collateral or wrapped SOL.</p><form id="source-form" class="source-form"><label>Pool address<input name="pool" required></label><label>Launch token mint<input name="mint" required></label><button class="primary" type="submit">Review source ↗</button></form></section>` : ""}
        <section class="panel details-panel">
          <div class="eyebrow">ACTIVITY</div>
          <h2>Recent trades</h2>
          <div id="recent">Loading trades...</div>
        </section>
      </div>
      ${
        m.status !== 0
          ? resultPanel(e)
          : `<aside class="panel trade-panel">
        <div class="eyebrow">MAKE YOUR MOVE</div>
        <h2>What do you believe?</h2>
        <p>
          Start with your view. We'll find the best trade within your budget.
        </p>
        <div class="tabs">
          <button
            data-mode="belief"
            class="${mode === "belief" ? "selected" : ""}"
          >
            My belief</button
          ><button
            data-mode="advanced"
            class="${mode === "advanced" ? "selected" : ""}"
          >
            Advanced curve
          </button>
        </div>
        <div class="form">
          <label>I think it lands between</label>
          <div class="range-inputs">
            <div class="input">
              <span>$</span
              ><input
                aria-label="Lower valuation in millions"
                data-field="low"
                type="number"
                min="1"
                value="${low}"
              /><span>M</span>
            </div>
            <span>and</span>
            <div class="input">
              <span>$</span
              ><input
                aria-label="Upper valuation in millions"
                data-field="high"
                type="number"
                min="1"
                value="${high}"
              /><span>M</span>
            </div>
          </div>
          <label for="confidence">And I'm <b>${confidence}%</b> sure</label
          ><input
            id="confidence"
            data-field="confidence"
            type="range"
            min="10"
            max="99"
            value="${confidence}"
          />
          <div class="range-label">
            <span>Less certain</span><span>More certain</span>
          </div>
          ${mode === "belief" ? `<label>I'm willing to risk up to</label><div class="input budget"><span>$</span><input aria-label="Risk budget in USDC" data-field="budget" type="number" min="1" value="${budget}"><span>USDC</span></div>` : `<label>Curve peak <b>${fdv(centre * 1e6)}</b></label><input data-field="centre" type="range" min="${Math.max(1, Math.round(sdk.impliedMedianFdv(m) / 1e6 / 10))}" max="${Math.round((sdk.impliedMedianFdv(m) / 1e6) * 10)}" value="${centre}"><label>Curve width <b>${width.toFixed(2)}</b></label><input data-field="width" type="range" min="${Math.max(0.05, sdk.toNumber(m.sigmaFloor))}" max="3" step="0.05" value="${width}"><p class="hint">Drag on the chart or use the controls to shape your trade. A wider curve means less certainty.</p>`}
        </div>
        <div class="quote">
          ${quote ? `<div><span>Collateral locked</span><b>${money(units(quote.collateral, m.collateralDecimals))}</b></div><div><span>Fee</span><b>${money(units(quote.fee, m.collateralDecimals))}</b></div><div class="total"><span>Total to post</span><b>${money(units(quote.total, m.collateralDecimals))} USDC</b></div><div class="expected"><span>Expected profit if you're right</span><b>${money(ev)}</b></div>` : `<p>${esc(quoteError || "Enter your belief to see a quote.")}</p>`}
        </div>
        <button
          class="primary"
          id="trade"
          ${!quote || state(m) !== "Open" ? "disabled" : ""}
        >
          ${state(m) !== "Open" ? "Trading closed" : account ? "Review and sign trade" : "Connect wallet to trade"}
          <span>↗</span>
        </button>
        <p class="fine">
          Collateral is locked until settlement. Only the latest unchanged trade
          can be undone. No liquidations.
        </p>
        ${m.collateralMint === FAUCET_MINT ? `<p class="faucet">${account ? `This is devnet demo money. <button type="button" class="link" data-faucet>Get 1,000 test USDC</button> (needs a little devnet SOL for fees, <a href="https://faucet.solana.com" target="_blank" rel="noopener noreferrer">get some here</a>).` : `This is devnet demo money. Connect a wallet with a little devnet SOL (<a href="https://faucet.solana.com" target="_blank" rel="noopener noreferrer">faucet.solana.com</a>), then get 1,000 free test USDC here.`}</p>` : ""}
        <div id="action-error"></div>
      </aside>`
      }
    </div>
    ${state(m) === "Open" ? `<div class="mobile-trade-bar"><div><span>MARKET MEDIAN</span><strong>${fdv(sdk.impliedMedianFdv(m))}</strong></div><button type="button" class="mobile-trade-button">Trade <span>↓</span></button></div>` : ""}
  </main>`;
}
