import {
  address,
  fixDecoderSize,
  fixEncoderSize,
  getAddressDecoder,
  getAddressEncoder,
  getArrayDecoder,
  getBooleanDecoder,
  getBytesDecoder,
  getBytesEncoder,
  getI128Decoder,
  getI128Encoder,
  getI64Decoder,
  getI64Encoder,
  getProgramDerivedAddress,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
  getU128Decoder,
  getU64Decoder,
  getU64Encoder,
  getU8Decoder,
  type Address,
} from "@solana/kit";

export const DEBUT_PROGRAM_ID: Address = address("2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh");
export const TOKEN_PROGRAM_ID: Address = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const SYSTEM_PROGRAM_ID: Address = address("11111111111111111111111111111111");
export const ASSOCIATED_TOKEN_PROGRAM_ID: Address = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export const MAX_SAMPLES = 64;

// sha256("global:<ix>")[..8] and sha256("account:<Name>")[..8], as Anchor derives them
export const IX = {
  createMarket: [103, 226, 97, 235, 200, 188, 251, 254],
  trade: [178, 144, 26, 216, 241, 187, 206, 130],
  undoTrade: [28, 187, 85, 247, 51, 203, 139, 98],
  addLiquidity: [181, 157, 89, 67, 143, 182, 52, 72],
  setSource: [136, 61, 231, 10, 214, 70, 18, 31],
  observe: [204, 78, 178, 115, 194, 147, 65, 74],
  settle: [175, 42, 185, 87, 144, 131, 102, 212],
  void: [55, 130, 74, 24, 235, 14, 16, 3],
  claimPosition: [168, 90, 89, 44, 203, 246, 210, 46],
  claimLp: [4, 196, 142, 10, 43, 200, 164, 3],
} as const;

export const ACCOUNT = {
  Market: [219, 190, 213, 55, 0, 227, 198, 154],
  Position: [170, 188, 143, 228, 122, 64, 247, 208],
  LpDeposit: [228, 76, 221, 138, 156, 203, 67, 139],
} as const;

const addr = getAddressEncoder();
const u64le = getU64Encoder();

export async function marketPda(creator: Address, id: bigint, programId = DEBUT_PROGRAM_ID) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: ["market", addr.encode(creator), u64le.encode(id)],
  });
  return pda;
}

export async function vaultPda(market: Address, programId = DEBUT_PROGRAM_ID) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: ["vault", addr.encode(market)],
  });
  return pda;
}

export async function positionPda(market: Address, index: bigint, programId = DEBUT_PROGRAM_ID) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: ["position", addr.encode(market), u64le.encode(index)],
  });
  return pda;
}

export async function depositPda(market: Address, index: bigint, programId = DEBUT_PROGRAM_ID) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: ["lp", addr.encode(market), u64le.encode(index)],
  });
  return pda;
}

export async function associatedTokenAddress(owner: Address, mint: Address, tokenProgram = TOKEN_PROGRAM_ID) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM_ID,
    seeds: [addr.encode(owner), addr.encode(tokenProgram), addr.encode(mint)],
  });
  return pda;
}

export interface CreateMarketArgs {
  id: bigint;
  label: Uint8Array;
  mu: bigint;
  sigma: bigint;
  sigmaFloor: bigint;
  backing: bigint;
  feeBps: number;
  tradingEnd: bigint;
  settleTime: bigint;
  window: bigint;
  spacing: bigint;
  grace: bigint;
  minSamples: number;
}

export const createMarketArgsEncoder = getStructEncoder([
  ["id", getU64Encoder()],
  ["label", fixEncoderSize(getBytesEncoder(), 32)],
  ["mu", getI128Encoder()],
  ["sigma", getI128Encoder()],
  ["sigmaFloor", getI128Encoder()],
  ["backing", getU64Encoder()],
  ["feeBps", getU16Encoder()],
  ["tradingEnd", getI64Encoder()],
  ["settleTime", getI64Encoder()],
  ["window", getI64Encoder()],
  ["spacing", getI64Encoder()],
  ["grace", getI64Encoder()],
  ["minSamples", getU16Encoder()],
]);

export interface TradeArgs {
  mu: bigint;
  sigma: bigint;
  xHat: bigint;
  maxCollateral: bigint;
}

export const tradeArgsEncoder = getStructEncoder([
  ["mu", getI128Encoder()],
  ["sigma", getI128Encoder()],
  ["xHat", getI128Encoder()],
  ["maxCollateral", getU64Encoder()],
]);

export const MarketStatus = { Open: 0, Settled: 1, Void: 2 } as const;
export const QuoteKind = { Usd: 0, Sol: 1 } as const;

const marketDecoder = getStructDecoder([
  ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ["creator", getAddressDecoder()],
  ["id", getU64Decoder()],
  ["label", fixDecoderSize(getBytesDecoder(), 32)],
  ["bump", getU8Decoder()],
  ["vaultBump", getU8Decoder()],
  ["status", getU8Decoder()],
  ["collateralMint", getAddressDecoder()],
  ["collateralDecimals", getU8Decoder()],
  ["mu", getI128Decoder()],
  ["sigma", getI128Decoder()],
  ["k", getI128Decoder()],
  ["sigmaFloor", getI128Decoder()],
  ["backing", getU64Decoder()],
  ["totalShares", getU64Decoder()],
  ["feeBps", getU16Decoder()],
  ["feePool", getU64Decoder()],
  ["openCollateral", getU64Decoder()],
  ["retainedFees", getU64Decoder()],
  ["tradeCount", getU64Decoder()],
  ["depositCount", getU64Decoder()],
  ["tradingEnd", getI64Decoder()],
  ["settleTime", getI64Decoder()],
  ["window", getI64Decoder()],
  ["spacing", getI64Decoder()],
  ["grace", getI64Decoder()],
  ["minSamples", getU16Decoder()],
  ["sourceSet", getBooleanDecoder()],
  ["baseMint", getAddressDecoder()],
  ["pool", getAddressDecoder()],
  ["observation", getAddressDecoder()],
  ["baseIsToken0", getBooleanDecoder()],
  ["quote", getU8Decoder()],
  ["quoteDecimals", getU8Decoder()],
  ["checkpointTotal", getU128Decoder()],
  ["lastObserved", getI64Decoder()],
  ["sampleCount", getU16Decoder()],
  ["samples", getArrayDecoder(getI128Decoder(), { size: MAX_SAMPLES })],
  ["outcome", getI128Decoder()],
]);

const positionDecoder = getStructDecoder([
  ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ["market", getAddressDecoder()],
  ["owner", getAddressDecoder()],
  ["index", getU64Decoder()],
  ["bump", getU8Decoder()],
  ["fMu", getI128Decoder()],
  ["fSigma", getI128Decoder()],
  ["gMu", getI128Decoder()],
  ["gSigma", getI128Decoder()],
  ["k", getI128Decoder()],
  ["collateral", getU64Decoder()],
  ["fee", getU64Decoder()],
]);

const depositDecoder = getStructDecoder([
  ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ["market", getAddressDecoder()],
  ["owner", getAddressDecoder()],
  ["index", getU64Decoder()],
  ["bump", getU8Decoder()],
  ["amount", getU64Decoder()],
  ["shares", getU64Decoder()],
  ["mu", getI128Decoder()],
  ["sigma", getI128Decoder()],
  ["k", getI128Decoder()],
]);

function checkDisc(data: Uint8Array, want: readonly number[], name: string) {
  if (!want.every((b, i) => data[i] === b)) throw new Error(`not a ${name} account`);
}

export function decodeMarket(data: Uint8Array) {
  checkDisc(data, ACCOUNT.Market, "Market");
  const { discriminator: _, samples, ...m } = marketDecoder.decode(data);
  return { ...m, samples: samples.slice(0, m.sampleCount) };
}
export type Market = ReturnType<typeof decodeMarket>;

export function decodePosition(data: Uint8Array) {
  checkDisc(data, ACCOUNT.Position, "Position");
  const { discriminator: _, ...p } = positionDecoder.decode(data);
  return p;
}
export type Position = ReturnType<typeof decodePosition>;

export function decodeDeposit(data: Uint8Array) {
  checkDisc(data, ACCOUNT.LpDeposit, "LpDeposit");
  const { discriminator: _, ...d } = depositDecoder.decode(data);
  return d;
}
export type LpDeposit = ReturnType<typeof decodeDeposit>;

/** Fixed-width label from a short string such as a ticker. */
export function label(text: string): Uint8Array {
  const out = new Uint8Array(32);
  out.set(new TextEncoder().encode(text).slice(0, 32));
  return out;
}

export function labelText(bytes: ArrayLike<number>): string {
  return new TextDecoder().decode(Uint8Array.from(bytes)).replace(/\0+$/, "");
}
