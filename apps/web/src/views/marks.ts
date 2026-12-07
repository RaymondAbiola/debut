// The product's own shapes stand in for decoration: a small bell curve as the
// logo mark, and the hero shows what a trade does to the market's curve.

export const curveMark = (size = 24) =>
  `<svg class="curve-mark" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19 C7 19 8.5 5 12 5 S17 19 22 19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

function bell(mu: number, sigma: number, height: number) {
  const points: string[] = [];
  for (let i = 0; i <= 80; i++) {
    const x = (i / 80) * 440;
    const z = (x - mu) / sigma;
    const y = 190 - height * Math.exp((-z * z) / 2);
    points.push(`${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return points.join(" ");
}

export function heroArt() {
  const market = bell(190, 70, 95);
  const belief = bell(270, 32, 150);
  return `<svg class="hero-curves" viewBox="0 0 440 230" role="img" aria-label="A wide market curve and a narrower belief curve to its right">
    <path d="${market} L440,190 L0,190 Z" fill="#c9dcc0"/>
    <path d="${market}" fill="none" stroke="#4a7342" stroke-width="2.5"/>
    <path d="${belief}" fill="none" stroke="#85561b" stroke-width="2.5" stroke-dasharray="6 5"/>
    <line x1="0" y1="190" x2="440" y2="190" stroke="#4a7342" stroke-opacity=".35"/>
    <text x="0" y="214">$100M</text><text x="190" y="214" text-anchor="middle">$400M</text><text x="440" y="214" text-anchor="end">$1.6B</text>
    <text x="120" y="86" class="tag">Market</text><text x="296" y="34" class="tag belief">Your view</text>
  </svg>`;
}
