import { AccountRole, address } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { SYSTEM_PROGRAM_ID } from "../../chains/shared/solana-ids";
import { selfTransferIx } from "./solanaSend";

const WALLET = address("Vote111111111111111111111111111111111111111");

describe("selfTransferIx", () => {
  it("is a System Transfer of the exact lamports from the wallet to itself", () => {
    const ix = selfTransferIx(WALLET, 4_821_000n);
    expect(ix.programAddress).toBe(SYSTEM_PROGRAM_ID);
    expect(ix.accounts).toEqual([
      { address: WALLET, role: AccountRole.WRITABLE_SIGNER },
      { address: WALLET, role: AccountRole.WRITABLE },
    ]);
    const view = new DataView(ix.data.buffer);
    expect(view.getUint32(0, true)).toBe(2);
    expect(view.getBigUint64(4, true)).toBe(4_821_000n);
  });
});

describe("signedBy", () => {
  it("is false when the covered wallet's signature slot is empty (another key signed)", async () => {
    const { compileTransaction, createTransactionMessage, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, appendTransactionMessageInstruction, getTransactionEncoder, blockhash } = await import("@solana/kit");
    const { signedBy } = await import("./solanaSend");
    const msg = pipe(
      createTransactionMessage({ version: "legacy" }),
      (m) => setTransactionMessageFeePayer(WALLET, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: blockhash("11111111111111111111111111111111"), lastValidBlockHeight: 1n }, m),
      (m) => appendTransactionMessageInstruction(selfTransferIx(WALLET, 1n), m),
    );
    const bytes = new Uint8Array(getTransactionEncoder().encode(compileTransaction(msg)));
    expect(await signedBy(bytes, WALLET)).toBe(false);
  });
});
