import { html } from "./html";
import { curveMark } from "./marks";
import { local } from "../config";
import * as sdk from "@debut/sdk";
import { esc, money, units, fdv, state } from "../format";
import type { ViewContext, Entry } from "../main";

function curve(e: Entry, min: number, max: number, featured = false) {
  const sigma = sdk.toNumber(e.market.sigma),
    mu = sdk.toNumber(e.market.mu);
  const values = Array.from(
    { length: 81 },
    (_, i) =>
      Math.exp(-(((min + ((max - min) * i) / 80 - mu) / sigma) ** 2) / 2) /
      sigma,
  );
  const peak = Math.max(...values, 1e-100);
  const line = values
    .map((v, i) => `${i ? "L" : "M"}${i * 5},${150 - (v / peak) * 120}`)
    .join(" ");
  const medianX = ((mu - min) / (max - min)) * 400;
  return `<svg class="${featured ? "featured-curve" : "mini-curve"}" viewBox="0 0 400 165" role="img" aria-label="${esc(sdk.labelText(e.market.label))} valuation distribution, median ${fdv(sdk.impliedMedianFdv(e.market))}">
    ${[30, 70, 110, 150].map((y) => `<line x1="0" x2="400" y1="${y}" y2="${y}" class="spark-grid"/>`).join("")}
    <path d="${line} L400,150 L0,150 Z" class="spark-area"/>
    <path d="${line}" class="spark-line"/>
    <line x1="${medianX}" x2="${medianX}" y1="25" y2="150" class="spark-median"/>
    <circle cx="${medianX}" cy="30" r="5" class="spark-dot"/>
  </svg>`;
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
function spotlight(e: Entry) {
  const m = e.market,
    mid = sdk.impliedMedianFdv(m),
    mu = sdk.toNumber(m.mu),
    sigma = sdk.toNumber(m.sigma);
  return `<div class="spotlight">
    <div class="spotlight-top"><span class="eyebrow">IN THE SPOTLIGHT</span><span class="badge ${state(m).toLowerCase()}"><i></i>${state(m)}</span></div>
    <div class="spotlight-title"><span class="token-icon">${esc(sdk.labelText(m.label).slice(0, 1))}</span><div><h2>${esc(sdk.labelText(m.label))}</h2><p>Launch valuation · +1 day</p></div><span class="spotlight-mark" aria-hidden="true">${curveMark(32)}</span></div>
    <div class="spotlight-price"><strong>${m.status === 1 ? fdv(sdk.xToFdv(m.outcome)) : m.status === 2 ? "Voided" : fdv(mid)}</strong><span>${m.status === 1 ? "Settled valuation" : m.status === 2 ? "Refunds open" : "Market median"}</span></div>
    ${curve(e, mu - sigma * 3, mu + sigma * 3, true)}
    <div class="spotlight-axis"><span>${fdv(Math.exp(mu - sigma * 3))}</span><span>Valuation · log scale</span><span>${fdv(Math.exp(mu + sigma * 3))}</span></div>
    <div class="spotlight-bottom"><div><span>${m.status === 0 ? "MARKET BACKING" : "BACKING RECORDED"}</span><b>${money(units(m.backing, m.collateralDecimals))}</b></div><button type="button" data-market="${e.address}">${state(m) === "Open" ? "Make your call" : "Explore market"}<span aria-hidden="true">↗</span></button></div>
  </div>`;
}
export function marketList(ctx: ViewContext) {
  const { entries, error, status } = ctx;
  const loading = status === "Loading markets...",
    unavailable = Boolean(error);
  const open = entries.filter((e) => state(e.market) === "Open");
  const unresolved = entries.filter((e) => e.market.status === 0);
  const sameMint =
    new Set(unresolved.map((e) => e.market.collateralMint)).size <= 1;
  const backing = unresolved.reduce(
    (sum, e) => sum + units(e.market.backing, e.market.collateralDecimals),
    0,
  );
  const latest = entries
    .filter((e) => e.market.status === 1)
    .sort((a, b) => Number(b.market.settleTime - a.market.settleTime))[0];
  const featured = open[0] || latest || entries[0];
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
  return html`<main class="home">
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow hero-kicker">
          <span class="signal-dot"></span> A MARKET FOR WHAT'S NEXT
        </div>
        <h1>The next launch.<br /><em>Your call.</em></h1>
        <p>
          Have a view on where a token lands? Put it on the curve. Trade your
          belief, with a risk you choose.
        </p>
        <div class="hero-actions">
          <a class="hero-cta" href="#market-section"
            >Explore markets <span aria-hidden="true">↗</span></a
          ><a
            class="hero-secondary"
            href="https://github.com/raymondabiola/debut#how-it-works"
            target="_blank"
            rel="noreferrer"
            >How Debut works <span aria-hidden="true">↗</span></a
          >
        </div>
        <div class="hero-meta">
          <span>${curveMark(18)} Every outcome. One market.</span
          ><span class="hero-network"
            >${local ? "Localnet" : "Devnet"} · Test funds only</span
          >
        </div>
      </div>
      <div class="hero-stage">
        ${loading ? '<div class="spotlight spotlight-loading" role="status"><div class="eyebrow">CONNECTING TO THE CHAIN</div><div class="skeleton-card"></div><p>Finding the next launch...</p></div>' : unavailable ? '<div class="spotlight spotlight-loading"><div class="eyebrow">MARKET DATA UNAVAILABLE</div><h2>The next move starts with real data.</h2><p>Retry below to reconnect to the network.</p></div>' : featured ? spotlight(featured) : '<div class="spotlight spotlight-loading"><div class="eyebrow">THE FIRST MOVE IS YOURS</div><h2>A new launch.<br>A new market.</h2><p>No markets on this network yet.</p><a class="hero-secondary" href="#create">Create a market ↗</a></div>'}
      </div>
    </section>
    <div class="live-strip">
      <div>
        <span>MARKETS ON ${local ? "LOCALNET" : "DEVNET"}</span
        ><strong
          >${loading ? "Loading" : unavailable ? "Unavailable" : String(entries.length).padStart(2, "0")}<small
            >${loading || unavailable ? "" : `${open.length} open for trading`}</small
          ></strong
        >
      </div>
      <div>
        <span>BACKING IN UNSETTLED MARKETS</span
        ><strong
          >${loading ? "Loading" : unavailable ? "Unavailable" : sameMint ? money(backing) : "See markets"}<small
            >Collateral on chain</small
          ></strong
        >
      </div>
      <div>
        <span>LATEST SCHEDULED SETTLEMENT</span
        ><strong
          >${loading ? "Loading" : unavailable ? "Unavailable" : latest ? fdv(sdk.xToFdv(latest.market.outcome)) : "No results yet"}<small
            >${latest && !unavailable && !loading ? esc(sdk.labelText(latest.market.label)) : ""}</small
          ></strong
        >
      </div>
    </div>
    <section class="market-section" id="market-section">
      <div class="section-head">
        <div>
          <div class="eyebrow">FIND YOUR CONVICTION</div>
          <h2>
            The launch board<span class="count"
              >${String(entries.length).padStart(2, "0")}</span
            >
          </h2>
        </div>
        <span class="board-note"
          ><i class="signal-dot"></i> ${local ? "Localnet" : "Devnet"} markets ·
          on-chain data</span
        >
      </div>
      ${error ? `<div class="notice error">${esc(error)} <button id="retry">Try again</button></div>` : ""}
      ${status && !loading ? `<div class="empty">${esc(status)}</div>` : ""}
      ${loading ? '<div class="market-grid skeleton-grid" role="status" aria-label="Loading markets"><div class="skeleton-card"></div><div class="skeleton-card"></div></div>' : ""}
      <div class="market-grid">
        ${entries
          .map((e) => {
            const m = e.market,
              mid = sdk.impliedMedianFdv(m);
            return `<button type="button" class="market-card card-${state(m).toLowerCase()}" data-market="${e.address}">
          <div class="card-top"><span class="token-icon">${esc(sdk.labelText(m.label).slice(0, 1).toUpperCase() || "?")}</span><span class="badge ${state(m).toLowerCase()}"><i></i>${state(m)}</span><span class="card-arrow" aria-hidden="true">↗</span></div>
          <h3>${esc(sdk.labelText(m.label))}</h3><p>Fully diluted valuation · one day after launch</p>
          <div class="card-chart"><div><div class="card-caption">${m.status === 1 ? "SETTLED AT" : m.status === 2 ? "REFUNDS OPEN" : "MARKET MEDIAN"}</div><div class="card-number">${m.status === 1 ? fdv(sdk.xToFdv(m.outcome)) : m.status === 2 ? "Voided" : fdv(mid)}</div></div>${curve(e, min, max)}</div>
          <div class="card-footer"><span>${m.status === 0 ? countdown(m.tradingEnd) : m.status === 1 ? "Settlement complete" : "Refunds open"}</span><span>${m.status === 0 ? "Backing" : "Backing recorded"} <b>${money(units(m.backing, m.collateralDecimals))}</b></span></div>
          <div class="card-bottom"><span>${e.opening ? `Opened at ${fdv(e.opening)}` : "Settlement from on-chain observations"}</span><b>${state(m) === "Open" ? "Explore market" : "View result"} ↗</b></div>
        </button>`;
          })
          .join("")}
      </div>
    </section>
    <section class="problem-section" aria-labelledby="problem-heading">
      <div class="problem-intro">
        <div>
          <div class="eyebrow">THE PROBLEM WITH PRE-LAUNCH MARKETS</div>
          <h2 id="problem-heading">
            You're early.<br /><em>The market isn't ready.</em>
          </h2>
        </div>
        <div class="problem-context">
          <p>
            Airdrop recipients, points farmers and early backers have value
            riding on a launch before they can sell. Yet the ways to take a view
            on that value come with a catch.
          </p>
          <div class="problem-audience">
            <span>Airdrop recipients</span><span>Points farmers</span
            ><span>Early backers</span>
          </div>
        </div>
      </div>
      <div class="problem-grid">
        <article class="problem-card">
          <div class="problem-card-top">
            <span class="eyebrow">01 / FRAGMENTED LIQUIDITY</span
            ><svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
              <path
                d="M3 7h18M8 16h21M3 25h18"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
              <path
                d="M25 4v6M4 13v6M25 22v6"
                stroke="currentColor"
                stroke-width="2"
              />
            </svg>
          </div>
          <h3>One launch. Too many separate bets.</h3>
          <p>
            Valuation ladders split liquidity across separate yes or no markets.
            Each threshold has its own thin book, and the odds can drift out of
            line with each other.
          </p>
          <div class="problem-takeaway">
            Your range and confidence don't fit into a single yes or no.
          </div>
          <a
            href="https://polymarket.com/event/predictfun-fdv-above-one-day-after-launch"
            target="_blank"
            rel="noreferrer"
            >See a real launch valuation ladder
            <span aria-hidden="true">↗</span></a
          >
        </article>
        <article class="problem-card">
          <div class="problem-card-top">
            <span class="eyebrow">02 / LIQUIDATION RISK</span
            ><svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
              <path
                d="M3 8h7l5 9 5-5 9 14M22 26h7v-7"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </div>
          <h3>A price spike can end your position.</h3>
          <p>
            Pre-launch perpetuals have no live token price to anchor their mark.
            A sharp move in the book can trigger liquidations before the token
            even launches.
          </p>
          <div class="problem-takeaway">
            The XPL pre-launch market showed how quickly that can happen.
          </div>
          <a
            href="https://cointelegraph.com/news/plasma-xpl-whale-manipulation-hyperliquid-justin-sun"
            target="_blank"
            rel="noreferrer"
            >Read about the XPL liquidations
            <span aria-hidden="true">↗</span></a
          >
        </article>
      </div>
    </section>
    <section class="why-section">
      <div class="why-copy">
        <div class="eyebrow">BEYOND YES OR NO</div>
        <h2>
          Your belief isn't binary.<br /><em>Your market shouldn't be.</em>
        </h2>
        <p>
          Debut puts your valuation range, confidence and budget into one trade.
          One pool holds every outcome. Positions are fully collateralized when
          opened, with no liquidations, and settle from the launch pool's
          time-weighted price.
        </p>
        <a
          class="solution-link"
          href="https://github.com/RaymondAbiola/debut#how-it-works"
          target="_blank"
          rel="noreferrer"
          >See how Debut works ↗</a
        >
      </div>
      <div class="comparison">
        <div class="compare-ladder">
          <span>THE USUAL WAY</span>
          <div class="ladder-rows">
            ${["Threshold A", "Threshold B", "Threshold C", "Threshold D"].map((x) => `<div><b>${x}</b><span>Yes <i>/</i> No</span></div>`).join("")}
          </div>
          <p>Separate markets.<br />Fragmented liquidity.</p>
        </div>
        <div class="compare-curve">
          <span>${curveMark(20)} THE DEBUT WAY</span
          ><svg
            viewBox="0 0 200 130"
            role="img"
            aria-label="Illustration: every valuation in one continuous market"
          >
            <path
              d="M0 115 C45 115 55 20 100 20 S155 115 200 115 L200 130 L0 130 Z"
              fill="currentColor"
              opacity=".12"
            />
            <path
              d="M0 115 C45 115 55 20 100 20 S155 115 200 115"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
            />
          </svg>
          <p>Every outcome.<br /><b>One pool of liquidity.</b></p>
        </div>
      </div>
    </section>
    <section class="how-strip">
      <div class="section-head">
        <div>
          <div class="eyebrow">FROM A HUNCH TO A POSITION</div>
          <h2>Make your first move.</h2>
        </div>
        <a
          href="https://github.com/raymondabiola/debut#how-it-works"
          target="_blank"
          rel="noreferrer"
          >Read the mechanics ↗</a
        >
      </div>
      <div class="how-steps">
        <div>
          <b>01 <span aria-hidden="true">↗</span></b
          ><strong>Call the range.</strong
          ><span
            >Choose where you think the launch valuation will land, and how sure
            you are.</span
          >
        </div>
        <div>
          <b>02 <span aria-hidden="true">↗</span></b
          ><strong>Name your risk.</strong
          ><span
            >Set your budget. See the collateral, fee and possible payoff before
            you sign.</span
          >
        </div>
        <div>
          <b>03 <span aria-hidden="true">↗</span></b
          ><strong>Move the market.</strong
          ><span
            >Your trade reshapes the curve. Every belief contributes to the
            market's view.</span
          >
        </div>
        <div>
          <b>04 <span aria-hidden="true">✓</span></b
          ><strong>Let the launch decide.</strong
          ><span
            >The launch pool's observed price determines the result. Claim from
            your portfolio.</span
          >
        </div>
      </div>
    </section>
  </main>`;
}
