import * as sdk from "@debut/sdk";
import { date, explorer, fdv, short } from "../format";
import type { Entry } from "../main";

export function resultPanel(entry: Entry) {
  const m = entry.market,
    settled = m.status === 1;
  return `<aside class="result-panel panel"><div class="eyebrow">${settled ? "MARKET RESOLVED" : "MARKET VOIDED"}</div><h2>${settled ? "The result is in." : "Refunds are open."}</h2><div class="result-value">${settled ? fdv(sdk.xToFdv(m.outcome)) : "Voided"}</div><p>${settled ? "Settled valuation, one day after launch." : "This market was voided. Eligible positions and deposits can be claimed in your portfolio."}</p><a class="result-link" href="#portfolio">View your portfolio ↗</a><div class="timeline"><div><i></i><span>Trading closed <b>${date(m.tradingEnd)}</b></span></div><div><i></i><span>Observation window began <b>${date(m.settleTime - m.window)}</b></span></div><div><i></i><span>${settled ? "Settlement scheduled" : "Settlement deadline"} <b>${date(m.settleTime)}</b></span></div></div><p class="hint">The account records the schedule, not the settlement transaction time.</p></aside>`;
}
export function samplesPanel(entry: Entry) {
  const m = entry.market,
    samples = m.samples.map(sdk.xToFdv),
    outcome = m.status === 1 ? sdk.xToFdv(m.outcome) : undefined;
  if (!samples.length)
    return `<section class="panel details-panel"><div class="eyebrow">SETTLEMENT DATA</div><h2>Observation samples</h2><p class="hint">No observation samples were recorded.</p></section>`;
  const vals = outcome ? [...samples, outcome] : samples;
  const min = Math.min(...vals) * 0.95,
    max = Math.max(...vals) * 1.05;
  const y = (v: number) => 85 - ((v - min) / (max - min)) * 65;
  return `<section class="panel details-panel samples-panel"><div class="section-head"><div><div class="eyebrow">SETTLEMENT DATA</div><h2>${samples.length} observation ${samples.length === 1 ? "sample" : "samples"}</h2></div><span class="hint">${m.sourceSet ? `<a target="_blank" rel="noreferrer" href="${explorer("address", m.pool)}">Pool ${short(m.pool)} ↗</a>` : ""}</span></div><svg viewBox="0 0 620 115" preserveAspectRatio="none" role="img" aria-label="Observation samples in recorded order${outcome ? `, settled at ${fdv(outcome)}` : ""}"><line x1="45" y1="85" x2="600" y2="85" class="chart-axis"/>${outcome ? `<line x1="45" x2="600" y1="${y(outcome)}" y2="${y(outcome)}" class="outcome-marker"/><text x="45" y="${y(outcome) - 6}">Result ${fdv(outcome)}</text>` : ""}${samples.map((v, i) => `<circle cx="${45 + (samples.length === 1 ? 277 : (i * 555) / (samples.length - 1))}" cy="${y(v)}" r="5" fill="#a74724"><title>Sample ${i + 1}: ${fdv(v)}</title></circle>`).join("")}<text x="45" y="105">First</text><text x="600" y="105" text-anchor="end">Last</text></svg><p class="hint">Samples shown in recorded order. Individual timestamps are not stored.</p></section>`;
}
