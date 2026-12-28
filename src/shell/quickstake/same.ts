/** The same wallet? Ethereum addresses are written with or without capitals; the other chains' are exact. */
export const sameWallet = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && (a === b || (a.startsWith("0x") && a.toLowerCase() === b.toLowerCase()));
