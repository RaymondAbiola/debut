# Debut web

Run `pnpm install` from the workspace root, then `pnpm --filter @debut/web dev`. The app defaults to Solana devnet. Copy `.env.example` to `.env.local` to set a different RPC URL or program ID. For a local validator use `VITE_RPC_URL=http://127.0.0.1:8899` and run the validator with the program and fixture as in `scripts/local-demo.sh`. `pnpm demo` runs a complete local market and stops the validator when it exits.

Connect a Wallet Standard wallet configured for the same network. Collateral mint addresses are read from markets. A trader needs the market's collateral token in their associated token account and SOL for fees.
