// Does what the user typed prove that their own app opened the new wallet? We never show its address, so its last
// characters can only come from that app. People also paste the words or the key here by mistake: that is caught first.
export type Typed = "right" | "wrong" | "short" | "secret";

/** A Stellar private key is as long as an address, but starts with S. */
const STELLAR_SECRET = /^S[A-Z2-7]{55}$/i;

export function compare(typed: string, address: string, min: number): Typed {
  const said = typed.trim();
  if (/\s/.test(said) || said.length > address.length || STELLAR_SECRET.test(said)) return "secret";
  // Apps copy a short form like 7xKX…gAsU: only its end counts.
  const end = said.split(/…|\.{2,}/).pop() ?? "";
  if (end.length < min) return "short";
  return address.toLowerCase().endsWith(end.toLowerCase()) ? "right" : "wrong";
}
