import type { Market } from "@debut/sdk";
import { RPC, local } from "./config";
export const esc = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const money = (n: number) =>
  (n < 0 ? "-$" : "$") +
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
export const units = (amount: bigint | number, decimals: number) =>
  Number(amount) / 10 ** decimals;
export const tokenUnits = (amount: number, decimals: number) =>
  BigInt(Math.round(amount * 10 ** decimals));
export const explorer = (kind: "address" | "tx", value: string) =>
  `https://explorer.solana.com/${kind}/${encodeURIComponent(value)}?${local ? `cluster=custom&customUrl=${encodeURIComponent(RPC)}` : "cluster=devnet"}`;
export const fdv = (n: number) =>
  n >= 1e9
    ? `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 2).replace(/\.00$/, "")}B`
    : n >= 1e6
      ? `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace(/\.0$/, "")}M`
      : money(n);
export const short = (s: string) => `${s.slice(0, 5)}...${s.slice(-4)}`;
export const date = (n: bigint) =>
  new Date(Number(n) * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export const state = (m: Market) =>
  m.status === 1
    ? "Settled"
    : m.status === 2
      ? "Void"
      : Number(m.tradingEnd) <= Date.now() / 1000
        ? "Observing"
        : "Open";
