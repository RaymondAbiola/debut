import { address } from "@solana/kit";
import { DEBUT_PROGRAM_ID } from "@debut/sdk";
export const RPC =
  import.meta.env.VITE_RPC_URL || "https://api.devnet.solana.com";
export const PROGRAM = address(
  import.meta.env.VITE_PROGRAM_ID || DEBUT_PROGRAM_ID,
);
export const local = /localhost|127\.0\.0\.1/.test(RPC);
export const chain = local ? "solana:localnet" : "solana:devnet";
export const FAUCET_MINT = local
  ? undefined
  : import.meta.env.VITE_FAUCET_MINT ||
    "ExfoZ1zGYa9NUz4jMjrywhJ8sgAvQaCqSa3uu3PCBeFA";
export const REPO_URL = "https://github.com/RaymondAbiola/debut";
