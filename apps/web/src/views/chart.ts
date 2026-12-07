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
export function chart(entry: Entry, ctx: ViewContext) {
  const { quote, low, high, confidence } = ctx;
  const m = entry.market;
  const mid = sdk.impliedMedianFdv(m);
  const lo = Math.max(1, mid / 30),
    hi = mid * 30;
  const pts = Array.from({ length: 101 }, (_, i) =>
    Math.exp(Math.log(lo) + ((Math.log(hi) - Math.log(lo)) * i) / 100),
  );
  const norm = (mu: bigint, sigma: bigint, x: number) => {
    const z = (Math.log(x) - sdk.toNumber(mu)) / sdk.toNumber(sigma);
    return Math.exp((-z * z) / 2) / sdk.toNumber(sigma);
  };
  const heights = pts.map((x) => norm(m.mu, m.sigma, x));
  const other = quote
    ? pts.map((x) => norm(quote!.to.mu, quote!.to.sigma, x))
    : [];
  const belief =
    low > 0 && high > low && confidence > 0 && confidence < 100
      ? sdk.curveFromBelief({
          lowUsd: low * 1e6,
          highUsd: high * 1e6,
          confidence: confidence / 100,
        })
      : null;
  const beliefHeights = belief
    ? pts.map((x) => norm(belief.mu, belief.sigma, x))
    : [];
  const max = Math.max(...heights, ...other, ...beliefHeights);
  const line = (v: number[]) =>
    v
      .map(
        (y, i) =>
          `${i ? "L" : "M"}${(i * 7.2).toFixed(1)},${(205 - (y / max) * 165).toFixed(1)}`,
      )
      .join(" ");
  const area = `${line(heights)} L720,205 L0,205 Z`;
  return html`<svg
    class="chart"
    viewBox="0 0 720 240"
    role="img"
    aria-label="Probability curves on a logarithmic valuation axis"
  >
    <line x1="0" y1="205" x2="720" y2="205" stroke="#d9ddd2" />
    <line x1="0" y1="120" x2="720" y2="120" stroke="#edf0e8" />
    <path d="${area}" fill="#d8e9cf" opacity=".75" />
    <path d="${line(heights)}" fill="none" stroke="#547c4c" stroke-width="3" />
    ${beliefHeights.length ? `<path d="${line(beliefHeights)}" fill="none" stroke="#dd8c59" stroke-width="3" stroke-dasharray="7 5"/>` : ""}${other.length ? `<path d="${line(other)}" fill="none" stroke="#4e5b4b" stroke-width="3" stroke-dasharray="2 4"/>` : ""}
    <circle
      class="drag-marker"
      cx="0"
      cy="0"
      r="7"
      fill="#4e5b4b"
      visibility="hidden"
    />
    <text x="0" y="232">${fdv(lo)}</text>
    <text x="360" y="232" text-anchor="middle">${fdv(mid)}</text>
    <text x="720" y="232" text-anchor="end">${fdv(hi)}</text>
  </svg>`;
}
