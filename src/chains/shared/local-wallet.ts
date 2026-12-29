// A wallet this page holds the key of: the new staking wallet of quick stake (B66). Only the shape and the
// "which one is open" slot live here, with no key code, so the home page never loads any. The /stake page
// (shell/quickstake/signer.ts) makes one; both pools' clients and the Stellar signing calls ask here first.
export type LocalKind = "stellar" | "evm" | "solana";

export type LocalWallet = {
  kind: LocalKind;
  address: string;
  /** Hex, no 0x: Solana Ed25519 / Ethereum personal_sign / Stellar SEP-53, as a wallet app would sign it. */
  signMessage: (message: Uint8Array) => Promise<string>;
  solanaSignTransaction: (tx: Uint8Array) => Promise<Uint8Array>;
  evmRequest: (method: string, params?: unknown[]) => Promise<unknown>;
  stellarSign: (xdr: string, passphrase: string) => Promise<string>;
};

/** What the page calls it wherever a wallet app's name would show. */
export const LOCAL_NAME = "your payout wallet";

let open: LocalWallet | null = null;

export function openLocalWallet(w: LocalWallet | null): void {
  open = w;
}

/** The open local wallet when it is `address`, else null (then the user's wallet app signs). */
export const localWalletFor = (address: string | null | undefined): LocalWallet | null =>
  open && address === open.address ? open : null;

/** What a money step says: `ask` when the user's wallet app must approve it. The wallet made here signs by itself, and
 *  "approve in your wallet" would send the user looking for a request that never comes (founder's test, 29 Dec). */
export const stepText = (address: string, ask: string): string =>
  localWalletFor(address) ? "Moving your USDC. Nothing to approve." : ask;
