import { createContext, useContext } from "react";
import type { ReactNode } from "react";

/** What the pool says about the connected wallet's stake. */
export type StakeSeen = "reading" | "failed" | "none" | "there";

/** What the Stake tab's step 1 asks of quick stake (QuickSlot.tsx). No key code here. */
export type QuickStep = {
  /** Starts quick stake with the typed amount. */
  open: (amount: string) => void;
  /** Step 1's body: the pool's own, or quick stake in its place. `onCovered`: read the covered count again. */
  step: (own: ReactNode, stake: StakeSeen, covered: number | null, onCovered: () => void) => ReactNode;
};
export const QuickStepContext = createContext<QuickStep>({ open: () => undefined, step: (own) => own });
export const useQuickStep = () => useContext(QuickStepContext);
