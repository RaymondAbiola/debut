import { html } from "./html";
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
export function payoff(ctx: ViewContext) {
  const { quote, selected } = ctx;
  if (!quote || !selected) return "";
  const mid = sdk.impliedMedianFdv(selected.market),
    data = sdk.payoffCurve(
      quote,
      selected.market.collateralDecimals,
      mid / 30,
      mid * 30,
      80,
    );
  const max = Math.max(...data.map((x) => Math.abs(x.pnl)), 0.01);
  const line = data
    .map((p, i) => `${i ? "L" : "M"}${i * 7.2},${60 - (p.pnl / max) * 45}`)
    .join(" ");
  return html`<div class="payoff">
    <div class="section-head">
      <div>
        <span class="eyebrow">YOUR PAYOFF</span>
        <h3>Where you win</h3>
      </div>
      <span class="hint">Profit after fees</span>
    </div>
    <svg
      viewBox="0 0 576 120"
      role="img"
      aria-label="Profit and loss at possible valuations"
    >
      <line
        x1="0"
        y1="60"
        x2="576"
        y2="60"
        stroke="#cbd1c4"
        stroke-dasharray="4 4"
      />
      <path d="${line}" fill="none" stroke="#527c4b" stroke-width="3" />
      <text x="0" y="115">${fdv(mid / 30)}</text>
      <text x="576" y="115" text-anchor="end">${fdv(mid * 30)}</text>
    </svg>
    <p class="hint">Above the dotted line is profit. Below it is loss.</p>
  </div>`;
}
