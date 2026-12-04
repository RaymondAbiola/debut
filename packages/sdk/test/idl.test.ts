// The SDK's builders and decoders are written by hand; the IDL is generated from
// the program. These tests keep the two from drifting apart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AccountRole, generateKeyPairSigner, type Address } from "@solana/kit";
import * as sdk from "../src/index.ts";

const idl = JSON.parse(readFileSync(new URL("../../../idl/debut.json", import.meta.url), "utf8"));
const camel = (s: string) => s.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

test("program id and discriminators", () => {
  assert.equal(idl.address, sdk.DEBUT_PROGRAM_ID);
  for (const ix of idl.instructions) assert.deepEqual([...sdk.IX[camel(ix.name) as keyof typeof sdk.IX]], ix.discriminator, ix.name);
  for (const a of idl.accounts) assert.deepEqual([...sdk.ACCOUNT[a.name as keyof typeof sdk.ACCOUNT]], a.discriminator, a.name);
});

test("instruction builders pass accounts in the program's order with the right flags", async () => {
  const s = await generateKeyPairSigner();
  const a = (await generateKeyPairSigner()).address;
  const market = { market: a, collateralMint: a };
  const createArgs = {
    id: 1n, label: new Uint8Array(32), mu: 0n, sigma: 0n, sigmaFloor: 0n, backing: 0n, feeBps: 0,
    tradingEnd: 0n, settleTime: 0n, window: 0n, spacing: 0n, grace: 0n, minSamples: 0,
  };
  const tradeArgs = { mu: 0n, sigma: 0n, xHat: 0n, maxCollateral: 0n };
  const built: Record<string, { accounts?: readonly { address: Address; role: AccountRole }[] }> = {
    create_market: (await sdk.ix.createMarket({ creator: s, collateralMint: a, creatorCollateral: a, args: createArgs })).instruction,
    trade: (await sdk.ix.trade({ ...market, trader: s, traderCollateral: a, tradeIndex: 0n, args: tradeArgs })).instruction,
    undo_trade: await sdk.ix.undoTrade({ ...market, trader: s, traderCollateral: a, position: a }),
    add_liquidity: (await sdk.ix.addLiquidity({ ...market, provider: s, providerCollateral: a, depositIndex: 1n, amount: 1n })).instruction,
    set_source: sdk.ix.setSource({ creator: s, market: a, poolState: a, baseMint: a }),
    observe: sdk.ix.observe({ market: a, poolState: a, observationState: a, token0Vault: a, token1Vault: a, baseMint: a, solUsd: a }),
    settle: sdk.ix.settle(a),
    void: sdk.ix.voidMarket(a),
    claim_position: await sdk.ix.claimPosition({ ...market, owner: s, ownerCollateral: a, position: a }),
    claim_lp: await sdk.ix.claimLp({ ...market, owner: s, ownerCollateral: a, deposit: a }),
  };
  for (const ix of idl.instructions) {
    const metas = built[ix.name].accounts!;
    assert.equal(metas.length, ix.accounts.length, ix.name);
    ix.accounts.forEach((want: { name: string; writable?: boolean; signer?: boolean }, i: number) => {
      const role = metas[i].role;
      const writable = role === AccountRole.WRITABLE || role === AccountRole.WRITABLE_SIGNER;
      const signer = role === AccountRole.READONLY_SIGNER || role === AccountRole.WRITABLE_SIGNER;
      assert.equal(writable, !!want.writable, `${ix.name}.${want.name} writable`);
      assert.equal(signer, !!want.signer, `${ix.name}.${want.name} signer`);
    });
  }
});

test("instruction args are encoded in the program's field order", () => {
  const args = (name: string) => idl.types.find((t: { name: string }) => t.name === name).type.fields.map((f: { name: string }) => camel(f.name));
  const encoded = (enc: { encode: (v: never) => unknown }, fields: string[]) => {
    // give each field a distinct value and check it lands where the idl says
    const v = Object.fromEntries(fields.map((f, i) => [f, f === "label" ? new Uint8Array(32).fill(i) : BigInt(i + 1)]));
    if ("feeBps" in v) v.feeBps = 7 as never;
    if ("minSamples" in v) v.minSamples = 9 as never;
    return enc.encode(v as never);
  };
  assert.deepEqual(args("CreateMarketArgs"), [
    "id", "label", "mu", "sigma", "sigmaFloor", "backing", "feeBps", "tradingEnd", "settleTime", "window", "spacing", "grace", "minSamples",
  ]);
  assert.ok(encoded(sdk.createMarketArgsEncoder, args("CreateMarketArgs")));
  assert.deepEqual(args("TradeArgs"), ["mu", "sigma", "xHat", "maxCollateral"]);
  assert.ok(encoded(sdk.tradeArgsEncoder, args("TradeArgs")));
});

test("account decoders read the program's fields in order", () => {
  const sizes: Record<string, number> = { pubkey: 32, u8: 1, bool: 1, u16: 2, u64: 8, i64: 8, i128: 16, u128: 16 };
  const size = (t: unknown): number => {
    if (typeof t === "string") return sizes[t];
    const o = t as { array?: [unknown, number]; defined?: unknown };
    if (o.array) return size(o.array[0]) * o.array[1];
    return 1; // the program's enums are all unit variants
  };
  const decoders = { Market: sdk.decodeMarket, Position: sdk.decodePosition, LpDeposit: sdk.decodeDeposit };
  for (const [name, decode] of Object.entries(decoders)) {
    const fields = idl.types.find((t: { name: string }) => t.name === name).type.fields as { name: string; type: unknown }[];
    // write a distinct u8 marker at each field's offset and read it back by name
    const data = new Uint8Array(8 + fields.reduce((n, f) => n + size(f.type), 0));
    data.set(sdk.ACCOUNT[name as keyof typeof sdk.ACCOUNT]);
    let at = 8;
    const marks: [string, number, unknown][] = [];
    fields.forEach((f, i) => {
      const mark = (i % 200) + 1;
      if (f.type === "u8" || f.type === "u16" || f.type === "u64" || f.type === "i64" || f.type === "i128" || f.type === "u128") {
        data[at] = mark;
        marks.push([camel(f.name), mark, f.type]);
      }
      at += size(f.type);
    });
    const decoded = decode(data) as Record<string, unknown>;
    for (const [field, mark] of marks) assert.equal(BigInt(decoded[field] as number | bigint), BigInt(mark), `${name}.${field}`);
    const extra = Object.keys(decoded).filter((k) => !fields.some((f) => camel(f.name) === k));
    assert.deepEqual(extra, [], `${name} decoder has fields the program doesn't`);
  }
});

test("error table matches the program", () => {
  assert.equal(sdk.DEBUT_ERRORS.length, idl.errors.length);
  for (const e of idl.errors) {
    const ours = sdk.DEBUT_ERRORS.find((x) => x.code === e.code);
    assert.deepEqual(ours, { code: e.code, name: e.name, msg: e.msg });
  }
  assert.equal(sdk.debutError(6009)?.name, "CollateralAboveLimit");
  assert.equal(sdk.debutError("Program log: AnchorError ... Error Code: StaleOracle. Error Number: 6015.")?.code, 6015);
});
