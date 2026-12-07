// Devnet test USDC faucet. The test mint's authority is a key anyone can derive
// from the public seed below, so a connected wallet can mint itself demo money.
// The token is worthless and exists only on devnet; the user's wallet pays fees.
import {
  address,
  createKeyPairFromPrivateKeyBytes,
  createNoopSigner,
  getAddressFromPublicKey,
  type Address,
  type Instruction,
} from "@solana/kit";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

export const FAUCET_SEED_TEXT = "debut devnet test usdc faucet v1";
export const FAUCET_UNITS = 1_000n * 1_000_000n;

export async function faucetSeed() {
  const text = new TextEncoder().encode(FAUCET_SEED_TEXT);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", text));
}

export async function faucetKeyPair() {
  return createKeyPairFromPrivateKeyBytes(await faucetSeed());
}

export async function faucetAddress(): Promise<Address> {
  return getAddressFromPublicKey((await faucetKeyPair()).publicKey);
}

export async function faucetInstructions(
  mint: Address,
  owner: Address,
): Promise<Instruction[]> {
  const [token] = await findAssociatedTokenPda({
    owner,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return [
    getCreateAssociatedTokenIdempotentInstruction({
      payer: createNoopSigner(address(owner)),
      ata: token,
      owner,
      mint,
    }),
    getMintToInstruction({
      mint,
      token,
      mintAuthority: createNoopSigner(await faucetAddress()),
      amount: FAUCET_UNITS,
    }),
  ];
}
