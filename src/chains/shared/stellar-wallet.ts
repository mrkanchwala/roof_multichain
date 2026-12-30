// Stellar wallets (Stellar Wallets Kit), ONE copy for every pool (B52 step 3, A2). Moved from the Stellar
// page's client.tsx; the history notes on each wallet stay there.
//
// The kit is a page-wide singleton (every method is static). Two pools use it on one site: the Stellar
// pool (its pool file's network, PUBLIC in production) and the Solana devnet pool (TESTNET, and only
// wallets that can sign messages, A5). So every call names the setup it needs, and `useKit` re-inits the
// kit when the setup differs from the last one. Never assume the kit is still on your network.

import { StellarWalletsKit, Networks } from "@creit.tech/stellar-wallets-kit";
import { allowedWallets } from "@creit.tech/stellar-wallets-kit/state";
import { VarialModule, VARIAL_ID } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { HotWalletModule } from "@creit.tech/stellar-wallets-kit/modules/hotwallet";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import { LobstrModule } from "@creit.tech/stellar-wallets-kit/modules/lobstr";
import { RabetModule } from "@creit.tech/stellar-wallets-kit/modules/rabet";
import { HanaModule } from "@creit.tech/stellar-wallets-kit/modules/hana";
import { MetaMaskModule } from "@creit.tech/stellar-wallets-kit/modules/metamask";
import { SITE, WALLET_METADATA } from "../../shell/lib/site";
import { decodeSignature, fromHex } from "./poll";
import { localWalletFor } from "./local-wallet";
import { signStellar } from "./stellar-sign";

/** Which kit setup a pool needs. `signMessageOnly`: list only wallets that implement SEP-43 signMessage
 *  (Albedo and Rabet refuse it; HOT is mainnet-only). A pool whose every later action is a signed
 *  message (the Solana pool) must not let a wallet in that can only sign transactions: it could stake
 *  and never withdraw. */
export type StellarKitSetup = { network: "public" | "testnet"; signMessageOnly: boolean };

const PASSPHRASE = { public: Networks.PUBLIC, testnet: Networks.TESTNET } as const;

/** The kit network for a pool file's passphrase. Anything but pubnet's passphrase is testnet. */
export const kitNetwork = (passphrase: string): StellarKitSetup["network"] => (passphrase === Networks.PUBLIC ? "public" : "testnet");

let metamask: MetaMaskModule | null = null;
/** MetaMask signs for Stellar mainnet only (connect-stellar 0.3.0): on a testnet pool it could connect and never sign, so it
 *  isn't listed there. One copy for the page: each one opens its own line to the extension. */
const mainnetOnly = (n: StellarKitSetup["network"]) => (n === "public" ? [(metamask ??= new MetaMaskModule())] : []);

function extensions(s: StellarKitSetup) {
  const signers = [new VarialModule(), ...mainnetOnly(s.network), new xBullModule(), new LobstrModule(), new HanaModule()];
  if (s.signMessageOnly) return s.network === "public" ? [...signers, new HotWalletModule()] : signers;
  return [new VarialModule(), ...mainnetOnly(s.network), new xBullModule(), new LobstrModule(), new RabetModule(), new HanaModule(),
    new AlbedoModule(), new HotWalletModule()];
}

/** Browser extensions that sign a Stellar transaction, for a covered wallet's proof send (one button each,
 *  B52 locked: "Send from <extension>"). Fresh instances, so a proof send never touches the kit's
 *  page-wide state (the staking wallet's connection). Albedo is a web popup and HOT is mainnet-only. */
export function stellarExtensionModules(network: StellarKitSetup["network"]) {
  return [new VarialModule(), ...mainnetOnly(network), new xBullModule(), new LobstrModule(), new RabetModule(), new HanaModule()];
}

let current: string | null = null;
let wcReady: Promise<void> | null = null;
const keyOf = (s: StellarKitSetup) => `${s.network}:${s.signMessageOnly}`;

function initKit(s: StellarKitSetup, extra: ReturnType<typeof extensions> = []) {
  StellarWalletsKit.init({ modules: [...extensions(s), ...extra], selectedWalletId: VARIAL_ID, network: PASSPHRASE[s.network] });
}

/** Puts the kit on `s` (re-inits only when the page last used a different setup). */
export function useKit(s: StellarKitSetup): void {
  if (current === keyOf(s)) return;
  initKit(s);
  current = keyOf(s);
  wcReady = null;
}

// Adds the kit's WalletConnect module the first time someone opens the Stellar picker. Re-running
// init() only resets the kit's module list (esm/sdk/kit.js), so this is safe.
function loadWalletConnect(s: StellarKitSetup): Promise<void> {
  wcReady ??= (async () => {
    const { WalletConnectModule, WalletConnectTargetChain } = await import("@creit.tech/stellar-wallets-kit/modules/wallet-connect");
    const wc = new WalletConnectModule({
      projectId: SITE.site.walletconnect_project_id,
      metadata: WALLET_METADATA,
      allowedChains: [s.network === "public" ? WalletConnectTargetChain.PUBLIC : WalletConnectTargetChain.TESTNET],
      // Own storage: the Ethereum/Solana WalletConnect module runs a separate client.
      signClientOptions: { customStoragePrefix: "safu-stellar" },
    });
    // The module starts its SignClient in the background (constructor, not awaited) and reports
    // "Install" in the picker until that finishes -- wait for it, up to 10 s.
    for (let i = 0; i < 50 && !(await wc.isAvailable()); i++) await new Promise((r) => setTimeout(r, 200));
    if (current === keyOf(s)) initKit(s, [wc]);
  })().catch((e) => {
    wcReady = null; // retry next time; extensions still work
    throw e;
  });
  return wcReady;
}

/** Opens the kit's picker; returns the chosen wallet's G-address. */
export async function connectStellar(s: StellarKitSetup): Promise<string> {
  useKit(s);
  // WalletConnect joins the list on first open; if it fails to load, extensions still work.
  await loadWalletConnect(s).catch(() => {});
  // Opened again, the kit shows its old list at once but only hears a choice after checking every wallet (up to 1 s): a
  // quick tap was lost and the page kept "Connecting...". With an empty list there is nothing to tap until it listens.
  allowedWallets.value = [];
  const { address } = await StellarWalletsKit.authModal();
  return address;
}

/** What the page calls a connected Stellar wallet: the kit doesn't say which account name it has. */
export const STELLAR_NAME = "Stellar wallet";

/** The kit's id of the wallet it signs with now; null when none is chosen. */
export function stellarWalletId(): string | null {
  try {
    return StellarWalletsKit.selectedModule.productId;
  } catch {
    return null;
  }
}

/** The same id when a reload can bring that wallet back: a phone (WalletConnect) session can't. */
export const stellarIdToRemember = (): string | null => {
  const id = stellarWalletId();
  return id === "wallet_connect" ? null : id;
};

/** Points the kit back at wallet `id`, so a signature is asked of the wallet the page shows. False when `s` has no such wallet. */
export function useStellarWallet(s: StellarKitSetup, id: string): boolean {
  useKit(s);
  try {
    StellarWalletsKit.setWallet(id);
    return true;
  } catch {
    return false;
  }
}

/** True when the remembered wallet's extension is in this browser; the kit then signs with it. No popup. */
export async function stellarStillThere(s: StellarKitSetup, id: string): Promise<boolean> {
  return useStellarWallet(s, id) && (await StellarWalletsKit.selectedModule.isAvailable());
}

export function disconnectStellar(): void {
  void StellarWalletsKit.disconnect();
}

/** The wallet signs a transaction envelope (XDR, base64) for `s`'s network. */
export async function stellarSignTransaction(s: StellarKitSetup, xdr: string, address: string): Promise<string> {
  useKit(s);
  return signStellar(xdr, PASSPHRASE[s.network], address);
}

/** SEP-43 signMessage. Returns the 64-byte Ed25519 signature. Wallets answer in base64 (the standard)
 *  or hex; anything that is not 64 bytes is refused here rather than sent on. */
export async function stellarSignMessage(s: StellarKitSetup, message: string, address: string): Promise<Uint8Array> {
  const local = localWalletFor(address);
  if (local) return fromHex(await local.signMessage(new TextEncoder().encode(message)));
  useKit(s);
  const { signedMessage } = await StellarWalletsKit.signMessage(message, { networkPassphrase: PASSPHRASE[s.network], address });
  const sig = decodeSignature(signedMessage);
  if (sig.length !== 64) throw new Error("WALLET_SIGNATURE_FORMAT");
  return sig;
}
