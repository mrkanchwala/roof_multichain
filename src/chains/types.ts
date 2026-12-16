import type { ComponentType, ReactNode } from "react";
import type { ProofNet } from "../shell/proof/types";

export type PoolTab = "stake" | "back" | "file" | "collect";

/** Everything the shell needs from one pool's chain code (B42). The shell owns layout and copy that
 *  is the same for every pool; the adapter owns wallets, contract calls and pool-specific parts. */
export interface ChainAdapter {
  id: string;
  /** Wallet + RPC client context for this pool's components. */
  Provider: ComponentType<{ children: ReactNode }>;
  /** The header's wallet button. */
  Wallet: ComponentType;
  /** A notice above the header (network not live, pool unreachable), or nothing. */
  Badge: ComponentType;
  /** The pool sentence under the shared headline. */
  Hero: ComponentType;
  /** One component per dapp tab. */
  panels: Record<PoolTab, ComponentType>;
  /** The "The pool" numbers section. */
  Numbers: ComponentType;
  /** Where this pool's covered-wallet proof goes (B52): its claim API and each chain's network. */
  proof: { apiBase: string; net: ProofNet };
}
