import { createSolanaRpc, getBase58Decoder } from "@solana/kit";
import { RPC, PROGRAM } from "./config";
export const bytes = (s: string) =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const client = createSolanaRpc(RPC);
export async function rpc(method: string, params: any[]) {
  return (client as any)[method](...params).send();
}
export async function accounts(discriminator: readonly number[]) {
  const encoded = getBase58Decoder().decode(Uint8Array.from(discriminator));
  return rpc("getProgramAccounts", [
    PROGRAM,
    {
      encoding: "base64",
      commitment: "confirmed",
      filters: [{ memcmp: { offset: 0n, bytes: encoded, encoding: "base58" } }],
    },
  ]);
}
