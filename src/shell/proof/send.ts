import { evmProofWallets, sendEvmProof } from "./evmSend";
import { sendSolanaProof, solanaProofWallets } from "./solanaSend";
import { STELLAR_KIT_WALLET, sendStellarProof, stellarProofWallets } from "./stellarSend";
import type { ProofChain, ProofNet, ProofTarget, ProofWallet } from "./types";
import { isEvm } from "./types";

/** The wallets this browser has for `chain`: extensions on a computer, the wallet itself in its own browser. */
export function proofWallets(chain: ProofChain): ProofWallet[] {
  if (chain === "solana") return solanaProofWallets();
  if (isEvm(chain)) return evmProofWallets();
  return hasStellarWallet() ? [STELLAR_KIT_WALLET] : [];
}

/** A Stellar extension or in-app wallet is present (Freighter, xBull, LOBSTR's browser). */
function hasStellarWallet(): boolean {
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.freighterApi || w.freighter || w.xBullSDK || w.lobstr);
}

/** Has the wallet sign and send the self-send. Returns the transaction id; throws WrongAccount. */
export function sendProof(walletId: string, target: ProofTarget, net: ProofNet): Promise<string> {
  if (target.chain === "solana") return sendSolanaProof(walletId, target, net);
  if (isEvm(target.chain)) return sendEvmProof(walletId, target, net);
  return sendStellarProof(walletId, target, net);
}

/** The same list once extensions that answer only when asked have answered (Stellar: Varial and the others
 *  set no page global). Never shorter than the quick list. */
export async function proofWalletsSettled(chain: ProofChain, net: ProofNet): Promise<ProofWallet[]> {
  if (chain !== "stellar") return proofWallets(chain);
  const found = await stellarProofWallets(net).catch(() => [] as ProofWallet[]);
  return found.length ? found : proofWallets(chain);
}
