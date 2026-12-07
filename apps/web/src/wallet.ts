import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getTransactionEncoder,
  getBase58Decoder,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from "@solana/kit";
import { chain } from "./config";
import { rpc } from "./rpc";
import type { Wallet } from "./main";
export async function sendTransaction(
  instruction: Instruction | Instruction[],
  wallet: Wallet,
  account: Wallet["accounts"][number],
  notice: (message: string, signature?: string) => void,
  cosign?: CryptoKeyPair,
) {
  notice("Waiting for your wallet...");
  try {
    const block = await rpc("getLatestBlockhash", [
      { commitment: "confirmed" },
    ]);
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(address(account!.address), m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
      (m) => appendTransactionMessageInstructions([instruction].flat(), m),
    );
    const compiled = compileTransaction(message);
    const transaction = getTransactionEncoder().encode(
      cosign ? await partiallySignTransaction([cosign], compiled) : compiled,
    );
    const result = await wallet.features[
      "solana:signAndSendTransaction"
    ].signAndSendTransaction({
      account,
      chain,
      transaction,
      options: { preflightCommitment: "confirmed" },
    });
    const signature = getBase58Decoder().decode(result[0].signature);
    notice("Transaction submitted. Waiting for confirmation...");
    for (let i = 0; i < 90; i++) {
      const response = await rpc("getSignatureStatuses", [
        [signature],
        { searchTransactionHistory: true },
      ]);
      const status = response.value[0];
      if (status?.err)
        throw new Error(
          `Transaction failed: ${JSON.stringify(status.err, (_, v) => (typeof v === "bigint" ? String(v) : v))}`,
        );
      if (
        status?.confirmationStatus === "confirmed" ||
        status?.confirmationStatus === "finalized"
      ) {
        notice("Transaction confirmed.", signature);
        return signature;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    notice("Confirmation is taking longer than expected.", signature);
    throw new Error(
      `Confirmation timed out. Check the transaction before retrying: ${signature}`,
    );
  } catch (e) {
    if (!String(e).includes("Confirmation timed out"))
      document.querySelector(".toast")?.remove();
    throw e;
  }
}
