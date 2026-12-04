import { readFileSync } from "node:fs";
import {
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  getBase64Encoder,
  getSignatureFromTransaction,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from "@solana/kit";
import { decodeMarket } from "@debut/sdk";

export function connect(rpcUrl: string, wsUrl = process.env.WS_URL ?? defaultWs(rpcUrl)) {
  const rpc = createSolanaRpc(rpcUrl);
  const rpcSubscriptions = createSolanaRpcSubscriptions(wsUrl);
  const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

  async function fetchData(address: Address) {
    const { value } = await rpc.getAccountInfo(address, { encoding: "base64" }).send();
    if (!value) throw new Error(`account ${address} not found`);
    return new Uint8Array(getBase64Encoder().encode(value.data[0]));
  }

  async function fetchMarket(address: Address) {
    return decodeMarket(await fetchData(address));
  }

  async function chainTime(): Promise<bigint> {
    const slot = await rpc.getSlot().send();
    const t = await rpc.getBlockTime(slot).send();
    return t === null ? BigInt(Math.floor(Date.now() / 1000)) : BigInt(t);
  }

  async function send(payer: KeyPairSigner, ixs: Instruction[]) {
    const { value: blockhash } = await rpc.getLatestBlockhash().send();
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    );
    const tx = await signTransactionMessageWithSigners(msg);
    await sendAndConfirm(tx as Parameters<typeof sendAndConfirm>[0], { commitment: "confirmed" });
    return getSignatureFromTransaction(tx);
  }

  return { rpc, fetchData, fetchMarket, chainTime, send };
}

// a local validator serves websockets one port above rpc
function defaultWs(rpcUrl: string) {
  const ws = rpcUrl.replace(/^http/, "ws");
  const m = ws.match(/:(\d+)(\/|$)/);
  return m ? ws.replace(`:${m[1]}`, `:${Number(m[1]) + 1}`) : ws;
}

/** Loads a Solana CLI keypair file. The bytes never leave this process. */
export async function loadSigner(path: string) {
  return createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
}
