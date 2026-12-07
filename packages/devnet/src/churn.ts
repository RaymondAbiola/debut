// Keeps the devnet demo moving: real swaps on the Raydium pool so its price
// history is live, the keeper's plan for the fast market (observe, settle), then
// claims for both traders and the liquidity provider once it settles.
//
//   DEVNET_KEYPAIR=<funded keypair file> node src/churn.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clusterApiUrl, Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount } from "@solana/spl-token";
import {
  CurveCalculator,
  DEV_API_URLS,
  FeeOn,
  Raydium,
  TxVersion,
} from "@raydium-io/raydium-sdk-v2";
import BN from "bn.js";
import {
  address,
  createKeyPairSignerFromBytes,
  type Instruction,
} from "@solana/kit";
import * as sdk from "@debut/sdk";
import { connect } from "@debut/keeper/chain";
import { nextAction } from "@debut/keeper/plan";

const RPC = process.env.RPC_URL ?? clusterApiUrl("devnet");
const STATE_DIR = new URL("../../../.devnet/", import.meta.url).pathname;
const state = JSON.parse(
  readFileSync(join(STATE_DIR, "state.json"), "utf8"),
) as Record<string, string>;
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const log = (...a: unknown[]) =>
  console.log(new Date().toISOString().slice(11, 19), ...a);
const load = (path: string) =>
  Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))),
  );

async function main() {
  const keyPath = process.env.DEVNET_KEYPAIR;
  if (!keyPath) throw new Error("set DEVNET_KEYPAIR");
  const payer = load(keyPath);
  const connection = new Connection(RPC, "confirmed");
  const chain = connect(RPC);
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
    },
  });

  async function swap() {
    const { poolInfo, poolKeys, rpcData } =
      await raydium.cpmm.getPoolInfoFromRpc(state.pool);
    const tokenIsA = poolInfo.mintA.address === state.token;
    const tokenReserve = tokenIsA ? rpcData.baseReserve : rpcData.quoteReserve;
    const usdcReserve = tokenIsA ? rpcData.quoteReserve : rpcData.baseReserve;
    // a random walk around $0.50: buy when below, sell when above, 0.3% to 1.5% of the reserve
    const price = usdcReserve.toNumber() / tokenReserve.toNumber();
    const buy = Math.random() < (price < 0.5 ? 0.65 : 0.35);
    const share = 0.003 + Math.random() * 0.012;
    const inputAmount = new BN(
      Math.floor((buy ? usdcReserve : tokenReserve).toNumber() * share),
    );
    const baseIn = buy ? !tokenIsA : tokenIsA;
    const swapResult = CurveCalculator.swapBaseInput(
      inputAmount,
      baseIn ? rpcData.baseReserve : rpcData.quoteReserve,
      baseIn ? rpcData.quoteReserve : rpcData.baseReserve,
      rpcData.configInfo!.tradeFeeRate,
      rpcData.configInfo!.creatorFeeRate,
      rpcData.configInfo!.protocolFeeRate,
      rpcData.configInfo!.fundFeeRate,
      rpcData.feeOn === FeeOn.BothToken || rpcData.feeOn === FeeOn.OnlyTokenB,
    );
    const { execute } = await raydium.cpmm.swap({
      poolInfo,
      poolKeys,
      inputAmount,
      swapResult,
      slippage: 0.01,
      baseIn,
      txVersion: TxVersion.V0,
    });
    const { txId } = await execute({ sendAndConfirm: true });
    log(`${buy ? "buy " : "sell"} at $${price.toFixed(4)}`, txId.slice(0, 12));
  }

  const fast = address(state.marketFast);
  let m = await chain.fetchMarket(fast);
  const signer = await createKeyPairSignerFromBytes(payer.secretKey);
  for (let i = 0; m.status === sdk.MarketStatus.Open; i++) {
    try {
      await swap();
    } catch (e) {
      log("swap failed:", (e as Error).message.slice(0, 120));
    }
    m = await chain.fetchMarket(fast);
    const action = nextAction(m, await chain.chainTime());
    if (
      action.kind === "observe" ||
      action.kind === "settle" ||
      action.kind === "void"
    ) {
      const ix =
        action.kind === "observe"
          ? sdk.ix.observe(
              sdk.observeAccounts(
                fast,
                m,
                sdk.decodeRaydiumPool(await chain.fetchData(m.pool)),
              ),
            )
          : action.kind === "settle"
            ? sdk.ix.settle(fast)
            : sdk.ix.voidMarket(fast);
      try {
        log(action.kind, await chain.send(signer, [ix]));
      } catch (e) {
        log(`${action.kind} failed:`, (e as Error).message.slice(0, 120));
      }
    } else if (action.kind === "wait") {
      log("keeper:", action.reason);
    }
    m = await chain.fetchMarket(fast);
    await sleep(40 + Math.random() * 30);
  }
  log(
    "fast market",
    m.status === sdk.MarketStatus.Settled
      ? `settled at $${(sdk.xToFdv(m.outcome) / 1e6).toFixed(1)}M from ${m.sampleCount} samples`
      : "voided",
  );

  const usdc = address(state.usdc);
  const claim = async (
    name: string,
    kp: Keypair,
    ix: (
      o: Awaited<ReturnType<typeof createKeyPairSignerFromBytes>>,
      ata: string,
    ) => Promise<Instruction>,
  ) => {
    const owner = await createKeyPairSignerFromBytes(kp.secretKey);
    const ata = (
      await getOrCreateAssociatedTokenAccount(
        connection,
        payer,
        new PublicKey(state.usdc),
        kp.publicKey,
      )
    ).address.toBase58();
    const before = BigInt(
      (await connection.getTokenAccountBalance(new PublicKey(ata))).value
        .amount,
    );
    log(`${name} claim`, await chain.send(owner, [await ix(owner, ata)]));
    const after = BigInt(
      (await connection.getTokenAccountBalance(new PublicKey(ata))).value
        .amount,
    );
    log(`${name} received ${Number(after - before) / 1e6} USDC`);
  };
  for (const name of ["alice", "bob"]) {
    const position = state[`trade:${name}:${fast}`];
    const path = join(STATE_DIR, `${name}.json`);
    if (!position || !existsSync(path)) continue;
    await claim(name, load(path), (owner, ata) =>
      sdk.ix.claimPosition({
        market: fast,
        collateralMint: usdc,
        owner,
        ownerCollateral: address(ata),
        position: address(position),
      }),
    );
  }
  await claim("liquidity provider", payer, async (owner, ata) =>
    sdk.ix.claimLp({
      market: fast,
      collateralMint: usdc,
      owner,
      ownerCollateral: address(ata),
      deposit: await sdk.depositPda(fast, 0n),
    }),
  );
  log("done");
}

await main();
