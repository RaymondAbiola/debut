// Hands the test USDC mint's authority to the public faucet key so the web app
// can mint demo money for any connected wallet. Devnet only, worthless token.
//
//   DEVNET_KEYPAIR=<keypair file of the current mint authority> node src/faucet-authority.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  clusterApiUrl,
  Connection,
  Keypair,
  PublicKey,
} from "@solana/web3.js";
import { AuthorityType, getMint, setAuthority } from "@solana/spl-token";
import { faucetAddress } from "../../../apps/web/src/faucet.ts";

const RPC = process.env.RPC_URL ?? clusterApiUrl("devnet");
const STATE = join(new URL("../../../.devnet/", import.meta.url).pathname, "state.json");
const keyPath = process.env.DEVNET_KEYPAIR;
if (!keyPath) throw new Error("set DEVNET_KEYPAIR");
const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(keyPath, "utf8"))),
);
const { usdc } = JSON.parse(readFileSync(STATE, "utf8")) as { usdc: string };
const mint = new PublicKey(usdc);
const connection = new Connection(RPC, "confirmed");
const faucet = new PublicKey(await faucetAddress());

const before = await getMint(connection, mint);
console.log("mint", usdc);
console.log("faucet authority", faucet.toBase58());
console.log("current authority", before.mintAuthority?.toBase58() ?? "none");
if (before.mintAuthority?.equals(faucet)) {
  console.log("already handed over");
} else {
  if (!before.mintAuthority?.equals(payer.publicKey))
    throw new Error("DEVNET_KEYPAIR is not the current mint authority");
  const sig = await setAuthority(
    connection,
    payer,
    mint,
    payer,
    AuthorityType.MintTokens,
    faucet,
  );
  console.log("handed over in", sig);
}
const after = await getMint(connection, mint);
console.log("authority now", after.mintAuthority?.toBase58() ?? "none");
