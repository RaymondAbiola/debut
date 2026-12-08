import { html } from "./html";
import { curveMark } from "./marks";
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
export function portfolio(ctx: ViewContext) {
  const { account, entries, positions, deposits, canUndo } = ctx;
  return html`<main class="portfolio">
    <div class="eyebrow">YOUR ACTIVITY</div>
    <h1>Your portfolio<span>.</span></h1>
    <p>Follow your positions and liquidity in one place.</p>
    ${
      !account
        ? `<div class="empty empty-state">${curveMark(40)}<h2>Your next move starts here.</h2><p>Connect your wallet to see your positions, follow your returns and claim settled trades.</p><a href="#markets">Explore the launch board ↗</a></div>`
        : `<section class="panel"><div class="section-head"><div><div class="eyebrow">POSITIONS</div><h2>Your trades</h2></div><span class="hint">${positions.length} total</span></div>${
            positions.length
              ? positions
                  .map((p) => {
                    const e = entries.find((x) => x.address === p.data.market);
                    if (!e) return "";
                    const m = e.market,
                      q = {
                        from: {
                          mu: p.data.fMu,
                          sigma: p.data.fSigma,
                          k: p.data.k,
                        },
                        to: {
                          mu: p.data.gMu,
                          sigma: p.data.gSigma,
                          k: p.data.k,
                        },
                        collateral: p.data.collateral,
                      };
                    const pnl =
                      m.status === 2
                        ? -units(p.data.fee, m.collateralDecimals)
                        : Number(
                            sdk.payoutAt(
                              q,
                              m.collateralDecimals,
                              m.status === 1
                                ? sdk.xToFdv(m.outcome)
                                : sdk.impliedMedianFdv(m),
                            ) -
                              p.data.collateral -
                              p.data.fee,
                          ) /
                          10 ** m.collateralDecimals;
                    return html`<div class="portfolio-row">
                      <div>
                        <b>${esc(sdk.labelText(m.label))}</b
                        ><small>${state(m)} · Position #${p.data.index}</small>
                      </div>
                      <div>
                        <b>${money(pnl)}</b
                        ><small
                          >${m.status === 0 ? "P&L at market median" : "Settlement P&L"}</small
                        >
                      </div>
                      ${m.status !== 0 ? `<button data-claim-position="${p.address}">Claim ↗</button>` : canUndo(p.data, m) ? `<button data-undo="${p.address}">Undo ↗</button>` : ""}
                    </div>`;
                  })
                  .join("")
              : '<div class="empty">No positions yet. Explore markets to make your first trade.</div>'
          }</section><section class="panel"><div class="eyebrow">LIQUIDITY</div><h2>Your deposits</h2>${
            deposits.length
              ? deposits
                  .map((d) => {
                    const e = entries.find((x) => x.address === d.data.market);
                    return e
                      ? `<div class="portfolio-row"><div><b>${esc(sdk.labelText(e.market.label))}</b><small>${state(e.market)}</small></div><div><b>${money(units(d.data.amount, e.market.collateralDecimals))}</b><small>Deposited</small></div>${e.market.status !== 0 ? `<button data-claim-deposit="${d.address}">Claim ↗</button>` : ""}</div>`
                      : "";
                  })
                  .join("")
              : '<div class="empty">No liquidity deposits yet.</div>'
          }</section>`
    }
    <div id="action-error"></div>
  </main>`;
}
