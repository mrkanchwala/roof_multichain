// B52 (founder 15 Dec): the readable sign-in a staker signs for covered wallets, instead of
// `SAFU_SESSION:v1:...` or a hex digest. Sign-In-With-Ethereum layout (EIP-4361), so EVM and Solana
// wallets show a proper "Sign in" screen; Stellar wallets sign a witness transaction that commits to
// the same text and shows a readable memo (stellarSignIn in chains/stellar/lib/claimApi.ts).
// MUST stay byte-identical with the claim API's signin_message.build: both test suites build the
// cases in signInMessage.fixtures.json (a copy of backend/tests/fixtures/signin_fixtures.json).
import { getJson, postJson } from "./http";
import { SITE } from "./site";
import type { SignInKind } from "./site";
import type { StakerPass } from "./stakerSession";
import { takeConnectSignIn } from "./connectSignIn";

export const NONCE_PATH = "/covered-wallets/nonce";
export const SIGNIN_PATH = "/covered-wallets/signin";
export const STAKE_PASS_PATH = "/covered-wallets/stake-pass";

/** Seconds -> `2026-12-15T10:47:00Z` (no milliseconds). */
export function iso(ts: number): string {
  return new Date(ts * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function buildSignIn(kind: SignInKind, address: string, nonce: string, issuedAt: number, chainId?: string): string {
  const s = SITE.signin;
  const lines = [`${s.domain} wants you to sign in with your ${s.chain_words[kind]} account:`, address, "",
    s.statement, "", `URI: ${s.uri}`, "Version: 1"];
  if (chainId !== undefined) lines.push(`Chain ID: ${chainId}`);
  lines.push(`Nonce: ${nonce}`, `Issued At: ${iso(issuedAt)}`, `Expiration Time: ${iso(issuedAt + s.nonce_seconds)}`);
  return lines.join("\n");
}

/** A one-time code from the pool's claim API, with the server's clock (a wrong device clock never matters). */
export async function fetchNonce(apiBase: string): Promise<{ nonce: string; issuedAt: number }> {
  const r = await getJson<{ nonce: string; issued_at: number }>(`${apiBase}${NONCE_PATH}`);
  return { nonce: r.nonce, issuedAt: r.issued_at };
}

/** Trades a signed sign-in for a 30-minute pass (backend staker_routes.py). */
export async function postSignIn(apiBase: string, body: Record<string, string>): Promise<StakerPass> {
  const r = await postJson<{ session: string; expires_at: number }>(`${apiBase}${SIGNIN_PATH}`, body);
  return { session: r.session, expiresAt: r.expires_at };
}

/** The sign-in fields a wallet builds the text from itself (WalletConnect One-Click Auth, Sign In With
 *  Solana). Same values as buildSignIn, so the claim API's parse + check accept either. */
export function signInFields(nonce: string, issuedAt: number) {
  const s = SITE.signin;
  return {
    domain: s.domain, uri: s.uri, statement: s.statement, version: "1", nonce,
    issuedAt: iso(issuedAt), expirationTime: iso(issuedAt + s.nonce_seconds),
  };
}

/** B52 one-prompt connect: the sign-in this wallet signed at connect (connectSignIn.ts) traded for a
 *  pass, or null when there is none or the claim API refuses it (the caller then asks as before). */
export async function passFromConnect(apiBase: string, kind: SignInKind, owner: string, staker: string): Promise<StakerPass | null> {
  const held = takeConnectSignIn(apiBase, kind, owner);
  if (!held) return null;
  try {
    return await postSignIn(apiBase, { staker, message: held.message, signature: held.signature, owner_chain: kind, owner });
  } catch {
    return null;
  }
}
