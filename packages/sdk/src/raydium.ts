import { address, getAddressDecoder, type Address } from "@solana/kit";

export const RAYDIUM_CPMM: Address = address("CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C");
export const RAYDIUM_CPMM_DEVNET: Address = address("DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb");
export const PYTH_RECEIVER: Address = address("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
export const WSOL: Address = address("So11111111111111111111111111111111111111112");
/** Pyth's sponsored SOL/USD price feed account (shard 0), on mainnet and devnet. */
export const PYTH_SOL_USD: Address = address("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
export const SOL_USD_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

export const POOL_STATE_DISC = [247, 237, 227, 245, 215, 195, 222, 70];
export const OBSERVATION_STATE_DISC = [122, 174, 197, 53, 129, 9, 165, 132];
export const POOL_STATE_SIZE = 637;
export const OBSERVATION_STATE_SIZE = 4075;

const addr = getAddressDecoder();
const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

/** The fields of a Raydium CPMM PoolState that Debut uses. */
export function decodeRaydiumPool(data: Uint8Array) {
  if (data.length < 413 || !POOL_STATE_DISC.every((b, i) => data[i] === b)) throw new Error("not a Raydium CPMM pool");
  const v = view(data);
  const at = (o: number): Address => addr.decode(data.subarray(o, o + 32));
  return {
    token0Vault: at(72),
    token1Vault: at(104),
    token0Mint: at(168),
    token1Mint: at(200),
    observation: at(296),
    mint0Decimals: data[331],
    mint1Decimals: data[332],
    openTime: v.getBigUint64(373, true),
  };
}

/** Accounts `observe` needs, from the market and its decoded pool. */
export function observeAccounts(
  marketAddress: Address,
  market: { pool: Address; observation: Address; baseMint: Address; quote: number },
  pool: ReturnType<typeof decodeRaydiumPool>,
  solUsd: Address = PYTH_SOL_USD,
) {
  return {
    market: marketAddress,
    poolState: market.pool,
    observationState: market.observation,
    token0Vault: pool.token0Vault,
    token1Vault: pool.token1Vault,
    baseMint: market.baseMint,
    solUsd: market.quote === 1 ? solUsd : undefined,
  };
}
