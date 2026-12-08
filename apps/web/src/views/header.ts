import { curveMark } from "./marks";
import { html } from "./html";
import { local, REPO_URL } from "../config";
import { short } from "../format";
import type { ViewContext } from "../main";
export function header(ctx: ViewContext) {
  const { view, account } = ctx;
  return html`<header>
    <a class="brand" href="#markets"
      ><span class="brand-icon">${curveMark()}</span> debut<span
        class="brand-dot"
        >.</span
      ></a
    >
    <nav>
      <a
        href="#markets"
        class="${view === "markets" || view === "market" ? "active" : ""}"
        >Markets</a
      ><a href="#portfolio" class="${view === "portfolio" ? "active" : ""}"
        >Portfolio</a
      ><a href="#create" class="${view === "create" ? "active" : ""}">Create</a>
    </nav>
    <div class="header-right">
      <a class="gh-link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">Source on GitHub <span>↗</span></a
      ><span class="network"><i></i>${local ? "Localnet" : "Devnet"}</span
      ><button class="wallet" id="connect">
        ${account ? short(account.address) : "Connect wallet"} <span>↗</span>
      </button>
    </div>
  </header>`;
}
