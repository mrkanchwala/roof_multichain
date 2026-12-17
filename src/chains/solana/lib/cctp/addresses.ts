// B52 step 3 (A3): the Solana pool's CCTP accounts, from the IDL's seeds and constants (the program's
// `instructions/cctp.rs`). Ethereum and Stellar wallets stake as a PDA identity; their USDC arrives in an
// inbox, then sits in the identity's `held` account until it is staked, backed or sent home.
// Same derivation as backend/solana_cctp.py; config/solana-vectors/cctp_addresses.txt pins both.
import { StrKey } from "@stellar/stellar-sdk";
import { bytes, num } from "../pool";
import { key, pda, poolAddress } from "../program";
import { fromHex } from "../../../shared/poll";

/** A home wallet on this pool: an Ethereum or a Stellar wallet (Solana wallets stake directly). */
export type HomeKind = "evm" | "stellar";
/** Which of the owner's two accounts: staking or backing. */
export type Mode = "stake" | "back";

export const MODE: Record<Mode, number> = {
  stake: Number(num("CCTP_MODE_STAKE")),
  back: Number(num("CCTP_MODE_BACK")),
};
/** Circle domains as the program knows them (it checks every burn against these). */
export const DOMAIN = {
  evm: Number(num("CCTP_DOMAIN_ETHEREUM")),
  stellar: Number(num("CCTP_DOMAIN_STELLAR")),
  solana: Number(num("CCTP_DOMAIN_SOLANA")),
} as const;

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The owner as CCTP writes it: 32 bytes (an Ethereum address left-padded with zeros). */
export function owner32(kind: HomeKind, owner: string): Uint8Array {
  if (kind === "stellar") return new Uint8Array(StrKey.decodeEd25519PublicKey(owner));
  if (!EVM_ADDRESS.test(owner)) throw new Error("Not an Ethereum address.");
  const out = new Uint8Array(32);
  out.set(fromHex(owner), Number(num("CCTP_EVM_PADDING")));
  return out;
}

/** A Circle domain as Circle writes it: big-endian u32. */
function domainBytes(d: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, d, false);
  return b;
}

export const authorityAddress = async () => pda([bytes("SEED_CCTP_AUTHORITY"), key(await poolAddress())]);
export const inboxAddress = async (mode: Mode) =>
  pda([bytes("SEED_CCTP_INBOX"), key(await poolAddress()), Uint8Array.of(MODE[mode])]);
export const identityAddress = async (kind: HomeKind, owner: string, mode: Mode) =>
  pda([bytes("SEED_CCTP_IDENTITY"), key(await poolAddress()), Uint8Array.of(MODE[mode]), domainBytes(DOMAIN[kind]), owner32(kind, owner)]);
export const cctpAccountAddress = async (identity: string) => pda([bytes("SEED_CCTP_ACCOUNT"), key(identity)]);
export const heldAddress = async (identity: string) => pda([bytes("SEED_CCTP_HELD"), key(identity)]);

/** Everything one owner needs, for one mode. */
export type OwnerAccounts = { identity: string; account: string; held: string };

export async function ownerAccounts(kind: HomeKind, owner: string, mode: Mode): Promise<OwnerAccounts> {
  const identity = await identityAddress(kind, owner, mode);
  const [account, held] = await Promise.all([cctpAccountAddress(identity), heldAddress(identity)]);
  return { identity, account, held };
}

/** sha256(SEP-53 prefix + the digest as 64 lowercase hex characters): what a Stellar wallet signs. */
export async function sep53Message(digestHex: string): Promise<Uint8Array> {
  const prefix = bytes("CCTP_SEP53_PREFIX");
  const text = new TextEncoder().encode(digestHex.toLowerCase());
  const all = new Uint8Array(prefix.length + text.length);
  all.set(prefix);
  all.set(text, prefix.length);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
}
