export const curveMark = (size = 24) =>
  `<svg class="curve-mark" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19 C7 19 8.5 5 12 5 S17 19 22 19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

export function heroArt() {
  return `<svg class="hero-curves" viewBox="0 0 440 230" role="img" aria-label="Illustration of a market curve moving towards a trader's belief"><path class="hero-area" d="M0 190 C90 190 105 70 190 70 S290 190 440 190 Z" fill="#b4c7ac"/><path class="hero-market" d="M0 190 C90 190 105 70 190 70 S290 190 440 190" fill="none" stroke="#294e33" stroke-width="3"/><path class="hero-belief" d="M0 190 C185 190 200 40 275 40 S355 190 440 190" fill="none" stroke="#a74724" stroke-width="3" stroke-dasharray="7 5"/><line x1="0" y1="190" x2="440" y2="190" stroke="#4a7342" stroke-opacity=".4"/><text x="80" y="58" class="tag">Market now</text><text x="286" y="30" class="tag belief">Your view</text><text x="0" y="214">LOWER VALUATION</text><text x="440" y="214" text-anchor="end">HIGHER VALUATION</text></svg>`;
}
