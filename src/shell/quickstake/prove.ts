// The user's own app shows it holds the new wallet's key (B66 review F3). The key page asks the question and checks the
// answer (src/keys/prove.ts); this side only carries both to the connected wallet.
import * as keys from "./keys";
import type { Kept } from "./keys";
import type { Payer } from "./pool";

/** One signature from the connected wallet. Right: the 12 words are deleted. Wrong: KEY_NOT_HELD, and they stay. */
export async function proveHeld(payer: Payer, k: Kept, passphrase: string): Promise<Kept> {
  const question = await keys.challenge(k.pool, k.address, passphrase);
  const answer = payer.kind === "stellar" ? await payer.stellarSign(question, k.address) : await payer.signMessage(question);
  return keys.prove(k.pool, k.address, answer);
}
