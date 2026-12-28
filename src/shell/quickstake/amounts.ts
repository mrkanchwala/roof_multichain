// Amount text <-> chain units, exactly (no floating point near money).
export const USDC_DECIMALS = 6;

/** "12.5" -> units at `decimals`; null when it is not a plain amount that fits. */
export function toUnits(text: string, decimals: number): bigint | null {
  const m = /^(\d+)(?:\.(\d*))?$/.exec(text.trim());
  if (!m || (m[2] ?? "").length > decimals) return null;
  return BigInt(m[1] + (m[2] ?? "").padEnd(decimals, "0"));
}

/** Units -> text without trailing zeros. */
export function fromUnits(units: bigint, decimals: number): string {
  const s = units.toString().padStart(decimals + 1, "0");
  const cut = s.length - decimals;
  return `${s.slice(0, cut)}.${s.slice(cut)}`.replace(/\.?0+$/, "");
}

export function units(text: string, decimals: number): bigint {
  const n = toUnits(text, decimals);
  if (n === null) throw new Error(`Not an amount: ${text}`);
  return n;
}
