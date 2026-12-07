import * as sdk from "@debut/sdk";
import { fdv, money } from "../format";
import type { ViewContext } from "../main";
export function payoff(ctx: ViewContext) {
  const { quote, selected } = ctx;
  if (!quote || !selected || selected.market.status !== 0) return "";
  const mid = sdk.impliedMedianFdv(selected.market),
    low = mid / 30,
    high = mid * 30;
  const data = sdk.payoffCurve(
    quote,
    selected.market.collateralDecimals,
    low,
    high,
    120,
  );
  const max = Math.max(...data.map((p) => Math.abs(p.pnl)), 0.01) * 1.1;
  const x = (i: number) => 65 + (i * 630) / 120,
    y = (p: number) => 120 - (p / max) * 90;
  const path = data
    .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.pnl).toFixed(1)}`)
    .join(" ");
  const fills = `${path} L695,120 L65,120 Z`;
  const crosses = data.slice(1).flatMap((p, i) => {
    const a = data[i];
    if (a.pnl * p.pnl >= 0) return [];
    const t = Math.abs(a.pnl) / (Math.abs(a.pnl) + Math.abs(p.pnl));
    const at = Math.exp(
      Math.log(a.fdv) + (Math.log(p.fdv) - Math.log(a.fdv)) * t,
    );
    return [{ x: x(i) + (t * 630) / 120, valuation: at }];
  });
  const ticks = [-1, -0.5, 0, 0.5, 1]
    .map(
      (t, i) =>
        `<line x1="65" x2="695" y1="${y(t * max)}" y2="${y(t * max)}" class="${t === 0 ? "chart-zero" : "chart-grid"}"/><text class="${i % 2 ? "mobile-minor-tick" : ""}" x="55" y="${y(t * max) + 4}" text-anchor="end">${money(t * max)}</text>`,
    )
    .join("");
  return `<div class="payoff"><div class="section-head"><div><span class="eyebrow">YOUR PAYOFF</span><h3>Where you win</h3></div><span class="hint">Profit after fees</span></div><svg class="payoff-chart" viewBox="0 0 720 250" preserveAspectRatio="none" tabindex="0" role="img" aria-label="Profit and loss after fees by valuation. Above zero is profit; below zero is loss." data-low="${low}" data-high="${high}" data-pnl="${data.map((p) => p.pnl.toFixed(6)).join(",")}"><defs><clipPath id="above-zero"><rect x="65" y="0" width="630" height="120"/></clipPath><clipPath id="below-zero"><rect x="65" y="120" width="630" height="110"/></clipPath></defs>${ticks}<path d="${fills}" fill="#dceedd" clip-path="url(#above-zero)"/><path d="${fills}" fill="#f7ddd7" clip-path="url(#below-zero)"/><path d="${path}" fill="none" stroke="#315c3d" stroke-width="3"/>${crosses.map((c) => `<circle cx="${c.x}" cy="120" r="4" fill="#354a38"><title>Break even near ${fdv(c.valuation)}</title></circle>`).join("")}<text x="65" y="241">${fdv(low)}</text><text x="695" y="241" text-anchor="end">${fdv(high)}</text></svg><div class="plot-readout payoff-readout" aria-live="polite">Move over the chart to see your profit or loss</div>${crosses.length ? `<div class="break-even-list" aria-label="Break-even valuations"><span>Break even near</span>${crosses.map((c) => `<span class="break-even-pill">${fdv(c.valuation)}</span>`).join("")}</div>` : ""}<p class="plot-caption">Valuation (log scale) · Dots mark break-even points</p></div>`;
}
