import * as sdk from "@debut/sdk";
import { fdv } from "../format";
import type { Entry, ViewContext } from "../main";

export function chart(entry: Entry, ctx: ViewContext) {
  const m = entry.market;
  const mid = sdk.impliedMedianFdv(m);
  const outcome = m.status === 1 ? sdk.xToFdv(m.outcome) : undefined;
  const lo = Math.max(1, Math.min(mid / 30, outcome ? outcome / 2 : Infinity));
  const hi = Math.max(mid * 30, outcome ? outcome * 2 : 0);
  const xs = Array.from({ length: 121 }, (_, i) =>
    Math.exp(Math.log(lo) + (Math.log(hi / lo) * i) / 120),
  );
  const density = (c: { mu: bigint; sigma: bigint }, x: number) => {
    const sigma = sdk.toNumber(c.sigma);
    const z = (Math.log(x) - sdk.toNumber(c.mu)) / sigma;
    return Math.exp((-z * z) / 2) / (sigma * Math.sqrt(2 * Math.PI));
  };
  const belief =
    m.status === 0 &&
    ctx.low > 0 &&
    ctx.high > ctx.low &&
    ctx.confidence > 0 &&
    ctx.confidence < 100
      ? sdk.curveFromBelief({
          lowUsd: ctx.low * 1e6,
          highUsd: ctx.high * 1e6,
          confidence: ctx.confidence / 100,
        })
      : null;
  const series = [
    xs.map((x) => density(m, x)),
    belief ? xs.map((x) => density(belief, x)) : [],
    ctx.quote && m.status === 0 ? xs.map((x) => density(ctx.quote!.to, x)) : [],
  ];
  const max = Math.max(...series.flat(), 0.01) * 1.08;
  const path = (values: number[]) =>
    values
      .map(
        (v, i) =>
          `${i ? "L" : "M"}${(60 + (i * 640) / 120).toFixed(1)},${(216 - (v / max) * 180).toFixed(1)}`,
      )
      .join(" ");
  const xPos = (x: number) => 60 + (Math.log(x / lo) / Math.log(hi / lo)) * 640;
  const grids = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (t, i) =>
        `<line x1="60" y1="${216 - t * 180}" x2="700" y2="${216 - t * 180}" class="chart-grid"/><text class="${i % 2 ? "mobile-minor-tick" : ""}" x="50" y="${220 - t * 180}" text-anchor="end">${(max * t).toFixed(2)}</text>`,
    )
    .join("");
  const ticks = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (t, i) =>
        `<text class="${i % 2 ? "mobile-minor-tick" : ""}" x="${60 + t * 640}" y="240" text-anchor="${i === 0 ? "start" : i === 4 ? "end" : "middle"}">${fdv(Math.exp(Math.log(lo) + Math.log(hi / lo) * t))}</text>`,
    )
    .join("");
  const marker = (x: number, label: string, cls: string, dy: number) =>
    `<line class="${cls}" x1="${xPos(x)}" y1="30" x2="${xPos(x)}" y2="216"/><text class="marker-label" x="${Math.min(650, Math.max(70, xPos(x) + 5))}" y="${dy}">${label}</text>`;
  return `<div class="plot-wrap"><svg class="chart" viewBox="0 0 720 255" preserveAspectRatio="none" role="img" tabindex="0" aria-label="Probability density by valuation on a logarithmic scale. Market median ${fdv(mid)}${outcome ? `; settled at ${fdv(outcome)}` : ""}." data-low="${lo}" data-high="${hi}" data-mu="${sdk.toNumber(m.mu)}" data-sigma="${sdk.toNumber(m.sigma)}"><text x="4" y="16" class="axis-title">DENSITY</text>${grids}<path d="${path(series[0])} L700,216 L60,216 Z" fill="#e3eee0"/><path d="${path(series[0])}" fill="none" stroke="#315c3d" stroke-width="3"/>${series[1].length ? `<path d="${path(series[1])}" fill="none" stroke="#a74724" stroke-width="3" stroke-dasharray="7 5"/>` : ""}${series[2].length ? `<path d="${path(series[2])}" fill="none" stroke="#4e5b4b" stroke-width="3" stroke-dasharray="2 4"/>` : ""}${marker(mid, "Market median", "median-marker", 24)}${outcome ? marker(outcome, "Settled", "outcome-marker", 40) : ""}<circle class="drag-marker" cx="0" cy="0" r="7" fill="#a74724" visibility="hidden"/><circle class="hover-dot" r="5" visibility="hidden"/><line x1="60" y1="216" x2="700" y2="216" class="chart-axis"/>${ticks}</svg><div class="plot-readout" aria-live="polite">Move over the chart to explore valuations</div><p class="plot-caption">Valuation (log scale) · Density per log valuation</p></div>`;
}

export function bracketOdds(entry: Entry, ctx: ViewContext) {
  const mid = sdk.impliedMedianFdv(entry.market);
  const bounds = [0, mid / 2, mid, mid * 2, Infinity];
  const belief =
    entry.market.status === 0 &&
    ctx.low > 0 &&
    ctx.high > ctx.low &&
    ctx.confidence > 0 &&
    ctx.confidence < 100
      ? sdk.curveFromBelief({
          lowUsd: ctx.low * 1e6,
          highUsd: ctx.high * 1e6,
          confidence: ctx.confidence / 100,
        })
      : null;
  return `<div class="brackets"><div class="section-head"><div><span class="eyebrow">ONE POOL, EVERY BRACKET</span><h3>Market odds by range</h3></div><span class="hint">Market${belief ? " / your belief" : ""}</span></div><div class="bracket-list">${bounds
    .slice(0, -1)
    .map((low, i) => {
      const high = bounds[i + 1];
      const p = sdk.impliedProbability(entry.market, low, high);
      const b = belief ? sdk.impliedProbability(belief, low, high) : 0;
      const label =
        i === 0
          ? `Under ${fdv(high)}`
          : i === 3
            ? `Over ${fdv(low)}`
            : `${fdv(low)} to ${fdv(high)}`;
      return `<div class="bracket-row"><span>${label}</span><div class="bar-track"><i style="width:${p * 100}%"></i>${belief ? `<em style="left:${Math.max(0, Math.min(100, b * 100))}%"></em>` : ""}</div><b>${Math.round(p * 100)}%${belief ? ` <small>/ ${Math.round(b * 100)}%</small>` : ""}</b></div>`;
    })
    .join(
      "",
    )}</div><p class="hint">Four views of the same curve, with liquidity in one market.</p></div>`;
}
