import * as sdk from "@debut/sdk";
import { tokenUnits } from "./format";

export function quoteBelief(
  market: sdk.Market,
  input: {
    low: number;
    high: number;
    confidence: number;
    budget: number;
    centre: number;
    width: number;
    mode: string;
  },
) {
  const { low, high, confidence, budget, centre, width, mode } = input;
  if (!(
    low > 0 &&
    high > low &&
    confidence > 0 &&
    confidence < 100 &&
    budget > 0 &&
    centre > 0 &&
    width > 0
  )) {
    throw new Error("Enter a valid range, confidence and budget.");
  }
  const belief = sdk.curveFromBelief({
    lowUsd: low * 1e6,
    highUsd: high * 1e6,
    confidence: confidence / 100,
  });
  return mode === "belief"
    ? sdk.quoteForBudget(
        market,
        belief,
        tokenUnits(budget, market.collateralDecimals),
      )
    : sdk.quoteTrade(market, {
        mu: sdk.fdvToX(centre * 1e6),
        sigma: sdk.fromNumber(width),
      });
}
