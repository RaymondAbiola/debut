import { AccountRole, getU64Encoder, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import {
  createMarketArgsEncoder,
  DEBUT_PROGRAM_ID,
  depositPda,
  IX,
  marketPda,
  positionPda,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  tradeArgsEncoder,
  vaultPda,
  type CreateMarketArgs,
  type TradeArgs,
} from "./program.ts";

type Meta = Instruction["accounts"] extends readonly (infer T)[] | undefined ? T : never;

const signer = (s: TransactionSigner, writable = true): Meta =>
  ({ address: s.address, role: writable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER, signer: s }) as Meta;
const w = (address: Address): Meta => ({ address, role: AccountRole.WRITABLE });
const r = (address: Address): Meta => ({ address, role: AccountRole.READONLY });

function ix(accounts: Meta[], disc: readonly number[], args?: Uint8Array, programAddress = DEBUT_PROGRAM_ID): Instruction {
  const data = new Uint8Array(8 + (args?.length ?? 0));
  data.set(disc);
  if (args) data.set(args, 8);
  return { programAddress, accounts, data };
}

export interface MarketRef {
  market: Address;
  collateralMint: Address;
  tokenProgram?: Address;
}

export async function createMarket(p: {
  creator: TransactionSigner;
  collateralMint: Address;
  creatorCollateral: Address;
  args: CreateMarketArgs;
  tokenProgram?: Address;
}) {
  const market = await marketPda(p.creator.address, p.args.id);
  const instruction = ix(
    [
      signer(p.creator),
      w(market),
      w(await vaultPda(market)),
      w(await depositPda(market, 0n)),
      r(p.collateralMint),
      w(p.creatorCollateral),
      r(p.tokenProgram ?? TOKEN_PROGRAM_ID),
      r(SYSTEM_PROGRAM_ID),
    ],
    IX.createMarket,
    new Uint8Array(createMarketArgsEncoder.encode(p.args)),
  );
  return { instruction, market };
}

/** `tradeIndex` is the market's current trade count, which names the new position. */
export async function trade(p: MarketRef & { trader: TransactionSigner; traderCollateral: Address; tradeIndex: bigint; args: TradeArgs }) {
  const position = await positionPda(p.market, p.tradeIndex);
  const instruction = ix(
    [
      signer(p.trader),
      w(p.market),
      w(await vaultPda(p.market)),
      w(position),
      r(p.collateralMint),
      w(p.traderCollateral),
      r(p.tokenProgram ?? TOKEN_PROGRAM_ID),
      r(SYSTEM_PROGRAM_ID),
    ],
    IX.trade,
    new Uint8Array(tradeArgsEncoder.encode(p.args)),
  );
  return { instruction, position };
}

export async function undoTrade(p: MarketRef & { trader: TransactionSigner; traderCollateral: Address; position: Address }) {
  return ix(
    [
      signer(p.trader),
      w(p.market),
      w(await vaultPda(p.market)),
      w(p.position),
      r(p.collateralMint),
      w(p.traderCollateral),
      r(p.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    IX.undoTrade,
  );
}

export async function addLiquidity(p: MarketRef & { provider: TransactionSigner; providerCollateral: Address; depositIndex: bigint; amount: bigint }) {
  const deposit = await depositPda(p.market, p.depositIndex);
  const instruction = ix(
    [
      signer(p.provider),
      w(p.market),
      w(await vaultPda(p.market)),
      w(deposit),
      r(p.collateralMint),
      w(p.providerCollateral),
      r(p.tokenProgram ?? TOKEN_PROGRAM_ID),
      r(SYSTEM_PROGRAM_ID),
    ],
    IX.addLiquidity,
    new Uint8Array(getU64Encoder().encode(p.amount)),
  );
  return { instruction, deposit };
}

/** Registers the token's Raydium CPMM pool (quoted in USDC or SOL) as the settlement source. */
export function setSource(p: { creator: TransactionSigner; market: Address; poolState: Address; baseMint: Address }) {
  return ix([signer(p.creator, false), w(p.market), r(p.poolState), r(p.baseMint)], IX.setSource);
}

/** `solUsd` is the Pyth SOL/USD price update account, needed only for SOL-quoted pools. */
export function observe(p: {
  market: Address;
  poolState: Address;
  observationState: Address;
  token0Vault: Address;
  token1Vault: Address;
  baseMint: Address;
  solUsd?: Address;
}) {
  return ix(
    [
      w(p.market),
      r(p.poolState),
      r(p.observationState),
      r(p.token0Vault),
      r(p.token1Vault),
      r(p.baseMint),
      // anchor reads its own program id as "no account" for optional slots
      r(p.solUsd ?? DEBUT_PROGRAM_ID),
    ],
    IX.observe,
  );
}

export function settle(market: Address) {
  return ix([w(market)], IX.settle);
}

export function voidMarket(market: Address) {
  return ix([w(market)], IX.void);
}

export async function claimPosition(p: MarketRef & { owner: TransactionSigner; ownerCollateral: Address; position: Address }) {
  return ix(
    [
      signer(p.owner),
      w(p.market),
      w(await vaultPda(p.market)),
      w(p.position),
      r(p.collateralMint),
      w(p.ownerCollateral),
      r(p.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    IX.claimPosition,
  );
}

export async function claimLp(p: MarketRef & { owner: TransactionSigner; ownerCollateral: Address; deposit: Address }) {
  return ix(
    [
      signer(p.owner),
      w(p.market),
      w(await vaultPda(p.market)),
      w(p.deposit),
      r(p.collateralMint),
      w(p.ownerCollateral),
      r(p.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    IX.claimLp,
  );
}
