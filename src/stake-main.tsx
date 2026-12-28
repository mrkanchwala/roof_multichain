// The /stake page's own entry (B66, S3): apart from the home page, so its key code is loaded nowhere else.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./shell/index.css";
import "./shell/quickstake/quick.css";
import { chainFromSearch, loadAdapter } from "./chains/registry";
import { StakePage } from "./shell/quickstake/StakePage";
import { readReturn } from "./shell/quickstake/phoneLink";
import type { QuickPool } from "./shell/quickstake/pool";

declare const __CHAIN_SOLANA__: boolean;

const QUICK: Record<string, () => Promise<QuickPool>> = {
  stellar: () => import("./chains/stellar/lib/quick").then((m) => m.quick),
  ...(__CHAIN_SOLANA__ ? { solana: () => import("./chains/solana/lib/quick").then((m) => m.quick) } : {}),
};

const { search } = window.location;
const back = readReturn(search);
if (back) {
  // The wallet's answer leaves the address bar at once: it has been read.
  const keep = new URLSearchParams(search);
  history.replaceState(null, "", `?${new URLSearchParams({ chain: keep.get("chain") ?? "", amount: keep.get("amount") ?? "" })}`);
}
const root = createRoot(document.getElementById("root")!);
Promise.all([loadAdapter(search), QUICK[chainFromSearch(search)]()])
  .then(([adapter, pool]) => {
    const { Provider } = adapter;
    root.render(<StrictMode><Provider><StakePage adapter={adapter} pool={pool} back={back} /></Provider></StrictMode>);
  })
  .catch(() => root.render(<div className="devnet-badge">The page didn't load. <a href={window.location.href}>Reload</a></div>));
