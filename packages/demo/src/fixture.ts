// Writes accounts for a local validator: a mock USDC mint, a launch token and a
// Raydium CPMM pool for it in the real PoolState/ObservationState layouts.
//
//   node src/fixture.ts <out dir> <mint authority pubkey>
//
// Load them with the flags written to <out dir>/validator-args.txt.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { address, generateKeyPairSigner, getAddressEncoder, none, some, type Address } from "@solana/kit";
import { AccountState, getMintEncoder, getTokenEncoder, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { OBSERVATION_STATE_DISC, OBSERVATION_STATE_SIZE, POOL_STATE_DISC, POOL_STATE_SIZE, RAYDIUM_CPMM } from "@debut/sdk";

const [outDir, authorityArg] = process.argv.slice(2);
if (!outDir || !authorityArg) {
  console.error("usage: node src/fixture.ts <out dir> <mint authority pubkey>");
  process.exit(1);
}
const authority = address(authorityArg);
const ONE = 1_000_000n;
const enc = getAddressEncoder();
mkdirSync(outDir, { recursive: true });

const files: [Address, string][] = [];
function account(key: Address, data: Uint8Array, owner: Address) {
  const file = join(outDir, `${key}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      pubkey: key,
      account: {
        lamports: 1_000_000_000,
        data: [Buffer.from(data).toString("base64"), "base64"],
        owner,
        executable: false,
        rentEpoch: 0,
        space: data.length,
      },
    }),
  );
  files.push([key, file]);
}

const mint = (supply: bigint, mintAuthority: Address | null) =>
  new Uint8Array(
    getMintEncoder().encode({
      mintAuthority: mintAuthority ? some(mintAuthority) : none(),
      supply,
      decimals: 6,
      isInitialized: true,
      freezeAuthority: none(),
    }),
  );
const token = (m: Address, owner: Address, amount: bigint) =>
  new Uint8Array(
    getTokenEncoder().encode({
      mint: m,
      owner,
      amount,
      delegate: none(),
      state: AccountState.Initialized,
      isNative: none(),
      delegatedAmount: 0n,
      closeAuthority: none(),
    }),
  );
const key = async () => (await generateKeyPairSigner()).address;

const usdc = await key();
const launch = await key();
const pool = await key();
const observation = await key();
const poolAuthority = await key();
const vault0 = await key();
const vault1 = await key();

// 2,000,000 tokens against 1,000,000 USDC with a 1B supply: $0.50 a token, $500M FDV
account(usdc, mint(1_000_000n * ONE, authority), TOKEN_PROGRAM_ADDRESS);
account(launch, mint(1_000_000_000n * ONE, null), TOKEN_PROGRAM_ADDRESS);
account(vault0, token(launch, poolAuthority, 2_000_000n * ONE), TOKEN_PROGRAM_ADDRESS);
account(vault1, token(usdc, poolAuthority, 1_000_000n * ONE), TOKEN_PROGRAM_ADDRESS);

const p = new Uint8Array(POOL_STATE_SIZE);
p.set(POOL_STATE_DISC);
p.set(enc.encode(vault0), 72);
p.set(enc.encode(vault1), 104);
p.set(enc.encode(launch), 168);
p.set(enc.encode(usdc), 200);
p.set(enc.encode(observation), 296);
p[331] = 6;
p[332] = 6;
account(pool, p, RAYDIUM_CPMM);

const o = new Uint8Array(OBSERVATION_STATE_SIZE);
o.set(OBSERVATION_STATE_DISC);
o[8] = 1;
o.set(enc.encode(pool), 11);
const now = BigInt(Math.floor(Date.now() / 1000));
new DataView(o.buffer).setBigUint64(43, now, true);
new DataView(o.buffer).setBigUint64(4043, now, true);
account(observation, o, RAYDIUM_CPMM);

writeFileSync(join(outDir, "fixture.json"), JSON.stringify({ usdc, launch, pool, observation, vault0, vault1 }, null, 2));
writeFileSync(join(outDir, "validator-args.txt"), files.map(([k, f]) => `--account ${k} ${f}`).join(" "));
console.log(`fixture written to ${outDir} (usdc ${usdc}, pool ${pool})`);
