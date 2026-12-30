import { createContext, useContext } from "react";
import type { PoolTab } from "../../chains/types";

/** Lets a panel open another of the pool's tabs. */
export const PoolTabContext = createContext<(tab: PoolTab) => void>(() => undefined);
export const useOpenTab = () => useContext(PoolTabContext);
