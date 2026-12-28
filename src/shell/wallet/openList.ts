// Opens the header's wallet list for one wanted address: there is only one Connect button, and the box that asked hears
// what the wallet answered. No wallet app is ever named or assumed: only the address that comes back counts.
const EVENT = "roof:wallet-list";

/** What happened after a wallet was picked. */
export type Heard = { type: "asked" } | { type: "got"; address: string } | { type: "refused" } | { type: "failed"; message: string };

/** `kind`: the network whose wallets to list. `only`: the one address that may connect. */
export type Ask = { kind: string; only: string; heard: (h: Heard) => void };

export const openWalletList = (ask: Ask): void => {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: ask }));
};

/** Returns the unsubscribe. */
export function onOpenWalletList(fn: (ask: Ask) => void): () => void {
  const heard = (e: Event) => fn((e as CustomEvent<Ask>).detail);
  window.addEventListener(EVENT, heard);
  return () => window.removeEventListener(EVENT, heard);
}
