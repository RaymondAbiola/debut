import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  generateKeyPairSigner,
  lamports,
  none,
  pipe,
  setTransactionMessageFeePayerSigner,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from "@solana/kit";
import { AccountState, getMintEncoder, getMintSize, getTokenDecoder, getTokenEncoder, getTokenSize } from "@solana-program/token";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import { DEBUT_PROGRAM_ID, TOKEN_PROGRAM_ID } from "../src/program.ts";

export const PROGRAM_SO = fileURLToPath(new URL("../../../target/deploy/debut.so", import.meta.url));
export const haveProgram = existsSync(PROGRAM_SO);

export class TxError extends Error {
  readonly logs: string[];
  constructor(logs: string[]) {
    super(logs.filter((l) => l.includes("Error") || l.includes("failed")).join("\n") || "transaction failed");
    this.logs = logs;
  }
}

export class Harness {
  svm = new LiteSVM();
  usdc!: Address;
  computeUsed: Record<string, bigint> = {};

  static async start() {
    const h = new Harness();
    h.svm.addProgramFromFile(DEBUT_PROGRAM_ID, PROGRAM_SO);
    h.usdc = (await generateKeyPairSigner()).address;
    h.setMint(h.usdc, 6, 0n);
    return h;
  }

  async user(sol = 10n): Promise<KeyPairSigner> {
    const s = await generateKeyPairSigner();
    this.svm.airdrop(s.address, lamports(sol * 1_000_000_000n));
    return s;
  }

  setMint(address: Address, decimals: number, supply: bigint) {
    const data = getMintEncoder().encode({
      mintAuthority: none(),
      supply,
      decimals,
      isInitialized: true,
      freezeAuthority: none(),
    });
    this.write(address, new Uint8Array(data), getMintSize());
  }

  /** A token account at a fresh or given address holding `amount`. */
  async tokenAccount(mint: Address, owner: Address, amount: bigint, at?: Address) {
    const address = at ?? (await generateKeyPairSigner()).address;
    const data = getTokenEncoder().encode({
      mint,
      owner,
      amount,
      delegate: none(),
      state: AccountState.Initialized,
      isNative: none(),
      delegatedAmount: 0n,
      closeAuthority: none(),
    });
    this.write(address, new Uint8Array(data), getTokenSize());
    return address;
  }

  write(address: Address, data: Uint8Array, size: number, owner: Address = TOKEN_PROGRAM_ID) {
    this.svm.setAccount({
      address,
      data,
      executable: false,
      lamports: lamports(this.svm.minimumBalanceForRentExemption(BigInt(size))),
      programAddress: owner,
      space: BigInt(size),
    } as never);
  }

  balance(tokenAccount: Address): bigint {
    const acc = this.svm.getAccount(tokenAccount);
    if (!acc.exists) return 0n;
    return getTokenDecoder().decode(acc.data).amount;
  }

  data(address: Address): Uint8Array | null {
    const acc = this.svm.getAccount(address);
    return acc.exists ? acc.data : null;
  }

  get now(): bigint {
    return this.svm.getClock().unixTimestamp;
  }

  warpTo(unix: bigint) {
    const c = this.svm.getClock();
    c.unixTimestamp = unix;
    c.slot += 1n;
    this.svm.setClock(c);
  }

  async send(payer: KeyPairSigner, ixs: Instruction[], tag?: string) {
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => this.svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    );
    const tx = await signTransactionMessageWithSigners(msg);
    const res = this.svm.sendTransaction(tx);
    this.svm.expireBlockhash();
    if (res instanceof FailedTransactionMetadata) throw new TxError(res.meta().logs());
    if (tag) this.computeUsed[tag] = res.computeUnitsConsumed();
    return res;
  }

  /** Runs a transaction that must fail, returning the program's error name. */
  async fails(payer: KeyPairSigner, ixs: Instruction[]): Promise<string> {
    try {
      await this.send(payer, ixs);
    } catch (e) {
      if (!(e instanceof TxError)) throw e;
      const line = e.logs.find((l) => l.includes("Error Code:"));
      return line ? line.replace(/.*Error Code: (\w+).*/, "$1") : e.message;
    }
    throw new Error("transaction unexpectedly succeeded");
  }
}

