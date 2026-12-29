/** First and last 4 characters: a full address breaks the phone layout (B18). */
export function shortAddr(a: string): string {
  return a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}
