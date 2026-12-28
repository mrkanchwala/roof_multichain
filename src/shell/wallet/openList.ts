// Opens the header's wallet list from anywhere on the page: there is only one Connect button.
const EVENT = "roof:wallet-list";

/** `kind`: the network whose wallets to list. */
export const openWalletList = (kind: string): void => {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }));
};

/** Returns the unsubscribe. */
export function onOpenWalletList(fn: (kind: string) => void): () => void {
  const heard = (e: Event) => fn((e as CustomEvent<string>).detail);
  window.addEventListener(EVENT, heard);
  return () => window.removeEventListener(EVENT, heard);
}
