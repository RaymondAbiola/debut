import { html } from "./html";
import { heroArt } from "./marks";
import { local } from "../config";
import * as sdk from "@debut/sdk";
import { esc, money, units, fdv, date, state } from "../format";
import type { ViewContext, Entry } from "../main";

function miniCurve(e: Entry, min: number, max: number) {
  const sigma = sdk.toNumber(e.market.sigma),
    mu = sdk.toNumber(e.market.mu);
  const values = Array.from(
    { length: 41 },
    (_, i) =>
      Math.exp(-(((min + ((max - min) * i) / 40 - mu) / sigma) ** 2) / 2) /
      sigma,
  );
  const peak = Math.max(...values, 1e-100);
  const line = values
    .map((v, i) => `${i ? "L" : "M"}${i * 4},${42 - (v / peak) * 35}`)
    .join(" ");
  return `<svg class="mini-curve" viewBox="0 0 160 45" aria-hidden="true"><path d="${line} L160,42 L0,42 Z" fill="#e3eee0"/><path d="${line}" fill="none" stroke="#315c3d" stroke-width="2"/></svg>`;
}
function countdown(timestamp: bigint) {
  const remaining = Number(timestamp) - Date.now() / 1000;
  if (remaining <= 0) return "Trading closed";
  const d = Math.floor(remaining / 86400),
    h = Math.floor((remaining % 86400) / 3600),
    min = Math.floor((remaining % 3600) / 60);
  return d
    ? `Closes in ${d}d ${h}h`
    : h
      ? `Closes in ${h}h ${min}m`
      : `Closes in ${min}m`;
}
export function marketList(ctx: ViewContext) {
  const { entries, error, status } = ctx;
  const min = entries.length
    ? Math.min(
        ...entries.map(
          (e) => sdk.toNumber(e.market.mu) - 3 * sdk.toNumber(e.market.sigma),
        ),
      )
    : 0;
  const max = entries.length
    ? Math.max(
        ...entries.map(
          (e) => sdk.toNumber(e.market.mu) + 3 * sdk.toNumber(e.market.sigma),
        ),
      )
    : 1;
  const loading = status === "Loading markets...";
  const unavailable = Boolean(error);
  const open = entries.filter((e) => e.market.status === 0);
  const sameMint = new Set(open.map((e) => e.market.collateralMint)).size <= 1;
  const backing = open.reduce(
    (sum, e) => sum + units(e.market.backing, e.market.collateralDecimals),
    0,
  );
  const latest = entries
    .filter((e) => e.market.status === 1)
    .sort((a, b) => Number(b.market.settleTime - a.market.settleTime))[0];
  return html`<main>
    <div class="hero">
      <div>
        <div class="eyebrow">
          THE LAUNCH MARKET
          <span class="hero-label"
            >${local ? "SOLANA LOCALNET" : "SOLANA DEVNET"}</span
          >
        </div>
        <h1>Have a view?<br /><em>Make it count.</em></h1>
        <p>
          Trade where the next token launch lands. One market, every possible
          outcome.
        </p>
        <a class="hero-cta" href="#market-section"
          >Explore markets <span>↘</span></a
        >
        <div class="hero-meta">
          <span><b>01</b> Pick a launch</span
          ><span><b>02</b> Share your belief</span
          ><span><b>03</b> Set your risk</span>
        </div>
      </div>
      <div class="hero-art">
        <span class="art-label">ONE LAUNCH, ONE CURVE</span>${heroArt()}
      </div>
    </div>
    <div class="live-strip">
      <div>
        <span>MARKETS ON DEVNET</span
        ><strong
          >${loading ? "Loading" : unavailable ? "Unavailable" : entries.length}</strong
        >
      </div>
      <div>
        <span>BACKING IN OPEN MARKETS</span
        ><strong
          >${loading ? "Loading" : unavailable ? "Unavailable" : open.length === 0 ? money(0) : sameMint ? `${money(backing)} collateral` : "See markets"}</strong
        >
      </div>
      <div>
        <span>LATEST SCHEDULED SETTLEMENT</span
        ><strong
          >${loading ? "Loading" : unavailable ? "Unavailable" : latest ? `${esc(sdk.labelText(latest.market.label))} · ${fdv(sdk.xToFdv(latest.market.outcome))}` : "No settlements yet"}</strong
        >
      </div>
    </div>
    <section class="market-section" id="market-section">
      <div class="section-head">
        <div>
          <div class="eyebrow">
            EXPLORE MARKETS
            <span class="count"
              >${String(entries.length).padStart(2, "0")}</span
            >
          </div>
          <h2>What's launching?</h2>
        </div>
        <span class="hint">Valuation, one day after launch</span>
      </div>
      ${error ? `<div class="notice error">${esc(error)} <button id="retry">Try again</button></div>` : ""}${status && !loading ? `<div class="empty">${esc(status)}</div>` : ""}${loading ? `<div class="market-grid skeleton-grid" role="status" aria-label="Loading markets"><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>` : ""}
      <div class="market-grid">
        ${entries
          .map((e) => {
            const m = e.market;
            return `<button class="market-card card-${state(m).toLowerCase()}" data-market="${e.address}"><div class="card-top"><span class="token-icon">${esc(sdk.labelText(m.label).slice(0, 1).toUpperCase() || "?")}</span><span class="badge ${state(m).toLowerCase()}"><i></i>${state(m)}</span></div><h3>${esc(sdk.labelText(m.label))}</h3><p>Fully diluted valuation at launch + 1 day</p><div class="card-chart">${miniCurve(e, min, max)}<div><div class="card-number">${m.status === 1 ? fdv(sdk.xToFdv(m.outcome)) : m.status === 2 ? "Voided" : fdv(sdk.impliedMedianFdv(m))}</div><div class="card-caption">${m.status === 1 ? "SETTLED AT" : m.status === 2 ? "REFUNDS OPEN" : "MARKET MEDIAN"}</div></div></div><div class="card-footer"><span>${m.status === 0 ? countdown(m.tradingEnd) : m.status === 1 ? "Settlement complete" : "Refunds open"}</span><span>${m.status === 0 ? "Backing" : "Backing recorded"} <b>${money(units(m.backing, m.collateralDecimals))}</b></span></div>${e.opening ? `<div class="card-opening">Opened at ${fdv(e.opening)}</div>` : ""}</button>`;
          })
          .join("")}
      </div>
    </section>
    <section class="how-strip">
      <div class="eyebrow">HOW IT WORKS</div>
      <div class="how-steps">
        <div>
          <b>01</b><strong>Share a belief</strong
          ><span>Choose a valuation range and confidence.</span>
        </div>
        <div>
          <b>02</b><strong>Set your budget</strong
          ><span>Decide how much you are willing to risk.</span>
        </div>
        <div>
          <b>03</b><strong>Move the curve</strong
          ><span>Your trade updates the market's view.</span>
        </div>
        <div>
          <b>04</b><strong>Market settles</strong
          ><span>The launch pool's price determines the result.</span>
        </div>
      </div>
      <a
        href="https://github.com/raymondabiola/debut#how-it-works"
        target="_blank"
        rel="noreferrer"
        >Read how Debut works ↗</a
      >
    </section>
    <section class="why-section">
      <div>
        <div class="eyebrow">A DIFFERENT WAY TO TRADE</div>
        <h2>One belief.<br /><em>One market.</em></h2>
        <p>
          Threshold ladders split liquidity across separate yes or no markets.
          Debut keeps every valuation in one pool.
        </p>
        <div class="evidence">
          <a
            href="https://polymarket.com/event/predictfun-fdv-above-one-day-after-launch"
            target="_blank"
            rel="noreferrer"
            >See a launch FDV ladder ↗</a
          ><a
            href="https://cointelegraph.com/news/plasma-xpl-whale-manipulation-hyperliquid-justin-sun"
            target="_blank"
            rel="noreferrer"
            >Read about pre-launch liquidations ↗</a
          >
        </div>
      </div>
      <div class="comparison">
        <div>
          <span>THE LADDER</span>
          <div class="ladder-rows">
            ${["Threshold A", "Threshold B", "Threshold C", "Threshold D", "Threshold E"].map((x) => `<div><b>${x}</b><span>Yes / No</span></div>`).join("")}
          </div>
          <p>Separate markets, separate books</p>
        </div>
        <div class="compare-curve">
          <span>THE DEBUT CURVE</span
          ><svg class="mini-curve" viewBox="0 0 160 45" aria-hidden="true">
            <path
              d="M0 42 C45 42 50 6 80 6 S115 42 160 42"
              fill="none"
              stroke="#315c3d"
              stroke-width="2"
            />
          </svg>
          <p>One curve, one pool</p>
        </div>
      </div>
    </section>
  </main>`;
}
