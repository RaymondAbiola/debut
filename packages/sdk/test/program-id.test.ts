import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSigner, type Address, type Instruction } from "@solana/kit";
import * as sdk from "../src/index.ts";

const createArgs = {
  id: 7n,
  label: new Uint8Array(32),
  mu: 0n,
  sigma: 0n,
  sigmaFloor: 0n,
  backing: 0n,
  feeBps: 0,
  tradingEnd: 0n,
  settleTime: 0n,
  window: 0n,
  spacing: 0n,
  grace: 0n,
  minSamples: 0,
};
const tradeArgs = { mu: 0n, sigma: 0n, xHat: 0n, maxCollateral: 0n };

async function buildAll(programId?: Address) {
  const s = await generateKeyPairSigner();
  const a = (await generateKeyPairSigner()).address;
  const market = { market: a, collateralMint: a, programId };
  const created = await sdk.ix.createMarket({ creator: s, collateralMint: a, creatorCollateral: a, args: createArgs, programId });
  const traded = await sdk.ix.trade({ ...market, trader: s, traderCollateral: a, tradeIndex: 3n, args: tradeArgs });
  const added = await sdk.ix.addLiquidity({ ...market, provider: s, providerCollateral: a, depositIndex: 2n, amount: 1n });
  return {
    s,
    a,
    created,
    traded,
    added,
    all: [
      created.instruction,
      traded.instruction,
      added.instruction,
      await sdk.ix.undoTrade({ ...market, trader: s, traderCollateral: a, position: a }),
      sdk.ix.setSource({ creator: s, market: a, poolState: a, baseMint: a, programId }),
      sdk.ix.observe({ market: a, poolState: a, observationState: a, token0Vault: a, token1Vault: a, baseMint: a, programId }),
      programId ? sdk.ix.settle(a, programId) : sdk.ix.settle(a),
      programId ? sdk.ix.voidMarket(a, programId) : sdk.ix.voidMarket(a),
      await sdk.ix.claimPosition({ ...market, owner: s, ownerCollateral: a, position: a }),
      await sdk.ix.claimLp({ ...market, owner: s, ownerCollateral: a, deposit: a }),
    ] as Instruction[],
  };
}

test("builders default to the deployed program id", async () => {
  const { all } = await buildAll();
  for (const ix of all) assert.equal(ix.programAddress, sdk.DEBUT_PROGRAM_ID);
});

test("a custom program id reaches every instruction and every derived address", async () => {
  const custom = (await generateKeyPairSigner()).address;
  const { s, a, created, traded, added, all } = await buildAll(custom);
  for (const ix of all) assert.equal(ix.programAddress, custom);

  const market = await sdk.marketPda(s.address, createArgs.id, custom);
  assert.equal(created.market, market);
  assert.notEqual(market, await sdk.marketPda(s.address, createArgs.id));
  const metas = created.instruction.accounts!;
  assert.equal(metas[2].address, await sdk.vaultPda(market, custom));
  assert.equal(metas[3].address, await sdk.depositPda(market, 0n, custom));

  assert.equal(traded.position, await sdk.positionPda(a, 3n, custom));
  assert.equal(traded.instruction.accounts![2].address, await sdk.vaultPda(a, custom));
  assert.equal(added.deposit, await sdk.depositPda(a, 2n, custom));

  // anchor reads the program's own id as an empty optional account
  const observe = all[5].accounts!;
  assert.equal(observe[observe.length - 1].address, custom);
});
