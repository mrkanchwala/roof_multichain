// B52 phone send over WalletConnect (spec §9 LOCKED v2): Trust, Rabby (Ethereum), Backpack (Solana), Freighter,
// LOBSTR, HOT (Stellar). The tapped wallet opens straight from its WalletConnect link (no in-app browser), the
// user approves the connection, comes back, then approves the send: 2 approvals. Its own SignClient and storage
// prefix, separate from the staking wallet's connection. Loaded with import() only when tapped (~2 MB).
import { SignClient } from "@walletconnect/sign-client";
import type { SessionTypes } from "@walletconnect/types";
import { getBase58Encoder, getBase64Decoder, getBase64Encoder, getTransactionDecoder, getTransactionEncoder } from "@solana/kit";
import type { Address, SignatureBytes, Transaction } from "@solana/kit";

import { SITE, WALLET_METADATA } from "../lib/site";
import type { Wallet } from "../lib/site";
import { buildSolanaSelfSend, sameSelfSend, submitSolanaSigned } from "../proof/solanaSend";
import { buildStellarSelfSend, stellarNet, submitStellar } from "../proof/stellarSend";
import type { ProofNet, ProofTarget } from "../proof/types";
import { WrongAccount, isEvm } from "../proof/types";
import { baseUnits } from "../proof/units";

// CAIP-2 ids WalletConnect names chains by (protocol constants: the genesis-hash prefixes and Stellar's names).
const SOLANA_CAIP: Record<string, string> = {
  "solana:devnet": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", // hardcode-ok: CAIP-2 id of Solana devnet
  "solana:mainnet": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", // hardcode-ok: CAIP-2 id of Solana mainnet
};

let client: Awaited<ReturnType<typeof SignClient.init>> | null = null;
async function signClient() {
  client ??= await SignClient.init({ projectId: SITE.site.walletconnect_project_id, metadata: WALLET_METADATA, customStoragePrefix: "safu-proof" });
  return client;
}

/** The one chain this send needs, as WalletConnect names it, and the method that signs or sends there. */
function chainOf(target: ProofTarget, net: ProofNet): { ns: string; chain: string; method: string } {
  if (isEvm(target.chain)) return { ns: "eip155", chain: `eip155:${net.evmChainId[target.chain]}`, method: "eth_sendTransaction" };
  if (target.chain === "solana") {
    const chain = SOLANA_CAIP[net.solana.walletChain];
    if (!chain) throw new Error("This Solana network can't be reached over WalletConnect.");
    return { ns: "solana", chain, method: "solana_signTransaction" };
  }
  const testnet = stellarNet(net).passphrase.startsWith("Test");
  return { ns: "stellar", chain: testnet ? "stellar:testnet" : "stellar:pubnet", method: "stellar_signXDR" };
}

/** The wallet's own WalletConnect link for this pairing; "" in the registry = the plain wc: link. */
export function wcLink(w: Wallet, uri: string): string {
  return w.link ? `${w.link}wc?uri=${encodeURIComponent(uri)}` : uri;
}

/** The covered account the session offers on `chain`, or WrongAccount. */
function accountIn(session: SessionTypes.Struct, ns: string, chain: string, want: string): string {
  const accounts = session.namespaces[ns]?.accounts ?? [];
  const mine = accounts.map((a) => a.split(":")).filter((p) => `${p[0]}:${p[1]}` === chain).map((p) => p[2]);
  const hit = mine.find((a) => (ns === "eip155" ? a.toLowerCase() === want.toLowerCase() : a === want));
  if (!hit) throw new WrongAccount(want);
  return hit;
}

/** Solana: the wallet returns its signature (or the whole signed transaction); we put it in and send. */
function withSignature(unsigned: Uint8Array, wallet: string, out: { signature?: string; transaction?: string }): Uint8Array {
  if (out.transaction) return sameSelfSend(unsigned, new Uint8Array(getBase64Encoder().encode(out.transaction)));
  if (!out.signature) throw new Error("The wallet didn't sign it.");
  const tx = getTransactionDecoder().decode(unsigned) as Transaction;
  const sig = getBase58Encoder().encode(out.signature) as unknown as SignatureBytes;
  const signed = { ...tx, signatures: { ...tx.signatures, [wallet as Address]: sig } };
  return new Uint8Array(getTransactionEncoder().encode(signed));
}

/**
 * Connects the tapped wallet over WalletConnect (`open` gets its link: the page navigates to it), checks the
 * covered account, has it sign or send the self-send, sends it if needed. Returns the transaction id.
 */
export async function sendOverWalletConnect(w: Wallet, target: ProofTarget, net: ProofNet, open: (href: string) => void): Promise<string> {
  const c = await signClient();
  const { ns, chain, method } = chainOf(target, net);
  const { uri, approval } = await c.connect({ optionalNamespaces: { [ns]: { chains: [chain], methods: [method], events: [] } } });
  if (!uri) throw new Error("WalletConnect didn't start.");
  open(wcLink(w, uri));
  const session = await approval();
  try {
    const account = accountIn(session, ns, chain, target.wallet);
    // Bring the wallet back to the front for the send (its own link; the plain wc: link can't re-open it).
    if (w.link) open(w.link);
    const request = <T>(params: unknown) => c.request<T>({ topic: session.topic, chainId: chain, request: { method, params } });
    if (ns === "eip155") {
      const value = "0x" + baseUnits(target.chain, target.amount).toString(16);
      return await request<string>([{ from: account, to: account, value }]);
    }
    if (ns === "solana") {
      const unsigned = await buildSolanaSelfSend(target, net);
      const out = await request<{ signature?: string; transaction?: string }>({ transaction: getBase64Decoder().decode(unsigned) });
      return await submitSolanaSigned(withSignature(unsigned, account, out), net);
    }
    const out = await request<{ signedXDR: string }>({ xdr: await buildStellarSelfSend(target, net) });
    return await submitStellar(stellarNet(net).horizon, out.signedXDR);
  } finally {
    c.disconnect({ topic: session.topic, reason: { code: 6000, message: "proof sent" } }).catch(() => undefined);
  }
}
