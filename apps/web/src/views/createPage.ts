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
export function createPage(ctx: ViewContext) {
  const { account } = ctx;
  return html`<main class="portfolio">
    <div class="eyebrow">FOR CREATORS</div>
    <h1>Create a market<span>.</span></h1>
    <p>Set the opening curve, backing and settlement schedule for a launch.</p>
    <form class="panel create-form" id="create-form">
      <h2>Market details</h2>
      <p class="hint">
        Amounts are in USDC. Dates and times use your local timezone.
      </p>
      <div class="create-grid">
        <label
          >Launch label<input
            name="label"
            required
            maxlength="32"
            placeholder="e.g. TOKEN" /></label
        ><label
          >Collateral mint<input
            name="mint"
            required
            placeholder="Devnet USDC mint address" /></label
        ><label
          >Opening median (USD)<input
            name="median"
            type="number"
            min="1"
            value="400000000"
            required /></label
        ><label
          >Opening width<input
            name="sigma"
            type="number"
            min="0.01"
            step="0.01"
            value="0.8"
            required /></label
        ><label
          >Narrowest curve<input
            name="floor"
            type="number"
            min="0.01"
            step="0.01"
            value="0.05"
            required /></label
        ><label
          >Backing (USDC)<input
            name="backing"
            type="number"
            min="1"
            step="0.01"
            value="10000"
            required /></label
        ><label
          >Fee (basis points)<input
            name="fee"
            type="number"
            min="0"
            max="10000"
            value="100"
            required /></label
        ><label
          >Trading closes<input
            name="end"
            type="datetime-local"
            required /></label
        ><label
          >Settlement time<input
            name="settle"
            type="datetime-local"
            required /></label
        ><label
          >Observation window (seconds)<input
            name="window"
            type="number"
            min="1"
            value="3600"
            required /></label
        ><label
          >Sample spacing (seconds)<input
            name="spacing"
            type="number"
            min="1"
            value="600"
            required /></label
        ><label
          >Minimum samples<input
            name="samples"
            type="number"
            min="1"
            max="64"
            value="5"
            required /></label
        ><label
          >Void grace period (seconds)<input
            name="grace"
            type="number"
            min="1"
            value="3600"
            required
        /></label>
      </div>
      <p class="fine">
        Your backing is locked in the market. Register a Raydium CPMM source
        before observation begins.
      </p>
      <button class="primary" type="submit">
        ${account ? "Create market" : "Connect wallet to create"} <span>↗</span>
      </button>
      <div id="action-error"></div>
    </form>
  </main>`;
}
