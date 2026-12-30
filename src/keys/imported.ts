// Does what the user typed prove that their own app opened the new wallet? We never show its address, so its last
// characters can only come from that app. People also paste the words or the key here by mistake: that is caught first.
export type Typed = "right" | "wrong" | "short" | "secret";

/** A Solana address is 43 or 44 characters, so another wallet's can be longer than this one. The longest address of all
 *  is Stellar's; the other chains' private keys are longer than that. */
const LONGEST_ADDRESS = 56;

/** A Stellar private key is as long as an address, but starts with S. */
const STELLAR_SECRET = /^S[A-Z2-7]{55}$/i;

/** Apps copy a short form like 7xKX…gAsU: only its end counts. */
const endOf = (said: string): string => said.split(/…|\.{2,}/).pop() ?? "";

/** Enough typed to be worth checking. */
export const enough = (typed: string, min: number): boolean => endOf(typed.trim()).length >= min;

export function compare(typed: string, address: string, min: number): Typed {
  const said = typed.trim();
  if (/\s/.test(said) || said.length > LONGEST_ADDRESS || STELLAR_SECRET.test(said)) return "secret";
  const end = endOf(said);
  if (end.length < min) return "short";
  return address.toLowerCase().endsWith(end.toLowerCase()) ? "right" : "wrong";
}
