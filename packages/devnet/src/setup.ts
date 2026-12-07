// Sets up a live Debut demo on devnet: test USDC, a demo launch token with a
// fixed supply, a real Raydium CPMM pool between them, a market that stays open
// through judging, a fast market that settles within the hour, and trades from
// two wallets. Progress is saved to .devnet/state.json so a rerun resumes.
//
//   DEVNET_KEYPAIR=<funded keypair file> node src/setup.ts
//
// Everything here is devnet test money. The token and the launch are a demo.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  clusterApiUrl,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  AuthorityType,
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  setAuthority,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  DEV_API_URLS,
  DEVNET_PROGRAM_ID,
  getCpmmPdaAmmConfigId,
  Raydium,
  TxVersion,
} from "@raydium-io/raydium-sdk-v2";
import BN from "bn.js";
import {
  address,
  createKeyPairSignerFromBytes,
  type Address,
} from "@solana/kit";
import * as sdk from "@debut/sdk";
import { connect } from "@debut/keeper/chain";

const RPC = process.env.RPC_URL ?? clusterApiUrl("devnet");
const STATE_DIR = new URL("../../../.devnet/", import.meta.url).pathname;
const STATE = join(STATE_DIR, "state.json");
const ONE = 1_000_000n;

type State = Record<string, string>;
mkdirSync(STATE_DIR, { recursive: true });
const state: State = existsSync(STATE)
  ? JSON.parse(readFileSync(STATE, "utf8"))
  : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));
const log = (...a: unknown[]) => console.log("[setup]", ...a);

function loadKeypair(path: string) {
  return Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))),
  );
}

// trader wallets are devnet throwaways kept next to the state file (gitignored)
function wallet(name: string) {
  const path = join(STATE_DIR, `${name}.json`);
  if (!existsSync(path))
    writeFileSync(
      path,
      JSON.stringify(Array.from(Keypair.generate().secretKey)),
      { mode: 0o600 },
    );
  return loadKeypair(path);
}

const kitSigner = (k: Keypair) => createKeyPairSignerFromBytes(k.secretKey);

async function main() {
  const keyPath = process.env.DEVNET_KEYPAIR;
  if (!keyPath)
    throw new Error("set DEVNET_KEYPAIR to a funded devnet keypair file");
  const payer = loadKeypair(keyPath);
  const connection = new Connection(RPC, "confirmed");
  const chain = connect(RPC);
  log(
    "payer",
    payer.publicKey.toBase58(),
    (await connection.getBalance(payer.publicKey)) / LAMPORTS_PER_SOL,
    "SOL",
  );

  // 1. test USDC and the demo launch token (1B supply, then the mint authority is revoked)
  if (!state.usdc) {
    state.usdc = (
      await createMint(connection, payer, payer.publicKey, null, 6)
    ).toBase58();
    save();
  }
  const usdc = new PublicKey(state.usdc);
  if (!state.token) {
    const token = await createMint(connection, payer, payer.publicKey, null, 6);
    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      token,
      payer.publicKey,
    );
    await mintTo(
      connection,
      payer,
      token,
      ata.address,
      payer,
      1_000_000_000n * ONE,
    );
    await setAuthority(
      connection,
      payer,
      token,
      payer,
      AuthorityType.MintTokens,
      null,
    );
    state.token = token.toBase58();
    save();
  }
  const token = new PublicKey(state.token);
  const payerUsdc = await getOrCreateAssociatedTokenAccount(
    connection,
    payer,
    usdc,
    payer.publicKey,
  );
  if (!state.usdcMinted) {
    await mintTo(
      connection,
      payer,
      usdc,
      payerUsdc.address,
      payer,
      2_000_000n * ONE,
    );
    state.usdcMinted = "1";
    save();
  }
  log("test USDC", state.usdc, "launch token", state.token);

  // 2. a real Raydium CPMM pool: 2,000,000 tokens against 1,000,000 USDC, $0.50 a token, $500M FDV
  if (!state.pool) {
    const raydium = await Raydium.load({
      owner: payer,
      connection,
      cluster: "devnet",
      disableFeatureCheck: true,
      disableLoadToken: true,
      blockhashCommitment: "finalized",
      urlConfigs: {
        ...DEV_API_URLS,
        BASE_HOST: "https://api-v3-devnet.raydium.io",
        OWNER_BASE_HOST: "https://owner-v1-devnet.raydium.io",
        SWAP_HOST: "https://transaction-v1-devnet.raydium.io",
        CPMM_LOCK: "https://dynamic-ipfs-devnet.raydium.io/lock/cpmm/position",
      },
    });
    const feeConfigs = await raydium.api.getCpmmConfigs();
    for (const c of feeConfigs)
      c.id = getCpmmPdaAmmConfigId(
        DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM,
        c.index,
      ).publicKey.toBase58();
    const mint = (m: PublicKey) => ({
      address: m.toBase58(),
      programId: TOKEN_PROGRAM_ID.toBase58(),
      decimals: 6,
    });
    const { execute, extInfo } = await raydium.cpmm.createPool({
      programId: DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM,
      poolFeeAccount: DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_FEE_ACC,
      mintA: mint(token) as never,
      mintB: mint(usdc) as never,
      mintAAmount: new BN((2_000_000n * ONE).toString()),
      mintBAmount: new BN((1_000_000n * ONE).toString()),
      startTime: new BN(0),
      feeConfig: feeConfigs[0],
      associatedOnly: false,
      ownerInfo: { useSOLBalance: true },
      txVersion: TxVersion.V0,
    });
    const { txId } = await execute({ sendAndConfirm: true });
    state.pool = extInfo.address.poolId.toBase58();
    state.poolTx = txId;
    save();
  }
  log("raydium pool", state.pool);

  const creator = await kitSigner(payer);
  const now = await chain.chainTime();

  async function market(
    key: string,
    label: string,
    backing: bigint,
    schedule: Partial<sdk.CreateMarketArgs>,
  ) {
    if (state[key]) return address(state[key]);
    const args: sdk.CreateMarketArgs = {
      id: now * 10n + BigInt(key === "marketLong" ? 1 : 2),
      label: sdk.label(label),
      mu: sdk.fdvToX(400e6),
      sigma: sdk.fromNumber(0.8),
      sigmaFloor: sdk.fromNumber(0.05),
      backing,
      feeBps: 100,
      tradingEnd: 0n,
      settleTime: 0n,
      window: 0n,
      spacing: 0n,
      grace: 0n,
      minSamples: 5,
      ...schedule,
    };
    const { instruction, market } = await sdk.ix.createMarket({
      creator,
      collateralMint: address(state.usdc),
      creatorCollateral: address(payerUsdc.address.toBase58()),
      args,
    });
    await chain.send(creator, [instruction]);
    await chain.send(creator, [
      sdk.ix.setSource({
        creator,
        market,
        poolState: address(state.pool),
        baseMint: address(state.token),
      }),
    ]);
    state[key] = market;
    save();
    return market;
  }

  // 3. one market open through judging, one that settles within the hour
  const judgingEnds = BigInt(Date.UTC(2026, 11, 15, 12, 0, 0) / 1000);
  const long = await market("marketLong", "DEMO", 10_000n * ONE, {
    tradingEnd: judgingEnds,
    settleTime: judgingEnds + 86_400n,
    window: 3_600n,
    spacing: 300n,
    grace: 86_400n,
  });
  const fast = await market("marketFast", "DEMO FAST", 2_000n * ONE, {
    tradingEnd: now + 600n,
    settleTime: now + 600n + 1_200n + 30n,
    window: 1_200n,
    spacing: 120n,
    grace: 3_600n,
  });
  log("markets", { long, fast });

  // 4. two traders with devnet SOL and test USDC, trading by budget
  const beliefs: [
    string,
    Address,
    Parameters<typeof sdk.curveFromBelief>[0],
    bigint,
  ][] = [
    ["alice", long, { lowUsd: 350e6, highUsd: 750e6 }, 400n * ONE],
    [
      "bob",
      long,
      { lowUsd: 60e6, highUsd: 250e6, confidence: 0.6 },
      250n * ONE,
    ],
    ["alice", fast, { lowUsd: 400e6, highUsd: 650e6 }, 100n * ONE],
    [
      "bob",
      fast,
      { lowUsd: 80e6, highUsd: 250e6, confidence: 0.6 },
      100n * ONE,
    ],
  ];
  for (const [name, m, belief, budget] of beliefs) {
    const key = `trade:${name}:${m}`;
    if (state[key]) continue;
    const kp = wallet(name);
    if ((await connection.getBalance(kp.publicKey)) < 0.02 * LAMPORTS_PER_SOL) {
      await sendAndConfirmTransaction(
        connection,
        new Transaction().add(
          SystemProgram.transfer({
            fromPubkey: payer.publicKey,
            toPubkey: kp.publicKey,
            lamports: 0.05 * LAMPORTS_PER_SOL,
          }),
        ),
        [payer],
      );
    }
    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      usdc,
      kp.publicKey,
    );
    if (ata.amount < budget)
      await mintTo(connection, payer, usdc, ata.address, payer, 5_000n * ONE);
    const signer = await kitSigner(kp);
    const mk = await chain.fetchMarket(m);
    const q = sdk.quoteForBudget(mk, sdk.curveFromBelief(belief), budget);
    if (!q) throw new Error(`${name}: market already agrees`);
    const { instruction, position } = await sdk.ix.trade({
      market: m,
      collateralMint: address(state.usdc),
      trader: signer,
      traderCollateral: address(ata.address.toBase58()),
      tradeIndex: mk.tradeCount,
      args: {
        mu: q.to.mu,
        sigma: q.to.sigma,
        xHat: q.xHat,
        maxCollateral: q.collateral,
      },
    });
    await chain.send(signer, [instruction]);
    state[key] = position;
    save();
    log(
      `${name} risked ${Number(q.total) / 1e6} USDC on`,
      m === long ? "DEMO" : "DEMO FAST",
    );
  }
  log("done; state in", STATE);
}

await main();
