import { html } from "./html";
import { heroArt } from "./marks";
import * as sdk from "@debut/sdk";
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
export function marketList(ctx: ViewContext) {
  const { entries, error, status } = ctx;
  return html`<main>
    <div class="hero">
      <div>
        <div class="eyebrow">THE LAUNCH MARKET</div>
        <h1>Have a view?<br /><em>Make it count.</em></h1>
        <p>
          Trade where the next token launch lands. One market, every possible
          outcome.
        </p>
        <div class="hero-meta">
          <span><b>01</b> Pick a launch</span
          ><span><b>02</b> Share your belief</span
          ><span><b>03</b> Set your risk</span>
        </div>
      </div>
      <div class="hero-art">
        <span class="art-label">ONE LAUNCH, ONE CURVE</span>
        ${heroArt()}
      </div>
    </div>
    <section class="market-section">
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
      ${error ? `<div class="notice error">${esc(error)} <button id="retry">Try again</button></div>` : ""}${status ? `<div class="empty">${esc(status)}</div>` : ""}
      <div class="market-grid">
        ${entries.map((e) => `<button class="market-card" data-market="${e.address}"><div class="card-top"><span class="token-icon">${esc(sdk.labelText(e.market.label).slice(0, 1).toUpperCase() || "?")}</span><span class="badge ${state(e.market).toLowerCase()}"><i></i>${state(e.market)}</span></div><h3>${esc(sdk.labelText(e.market.label))}</h3><p>Fully diluted valuation at launch + 1 day</p><div class="card-number">${e.market.status === 1 ? fdv(sdk.xToFdv(e.market.outcome)) : e.market.status === 2 ? "Voided" : fdv(sdk.impliedMedianFdv(e.market))}</div><div class="card-caption">${e.market.status === 1 ? "SETTLED AT" : e.market.status === 2 ? "REFUNDS OPEN" : "MARKET MEDIAN"} <span>↗</span></div><div class="card-footer"><span>Opened at <b>${e.opening ? fdv(e.opening) : "Unavailable"}</b></span><span>Closes <b>${date(e.market.tradingEnd)}</b></span></div></button>`).join("")}
      </div>
    </section>
  </main>`;
}
