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

/** What a wallet holds, short enough to read (3 digits that count), rounded DOWN: never more than is there. */
export function heldText(n: bigint, decimals: number): string {
  const step = 10n ** BigInt(Math.max(0, n.toString().length - 3));
  return fromUnits((n / step) * step, decimals);
}

/** A fee amount short enough to read (3 digits that count), rounded UP: never less than what is needed, never "0.000000". */
export function feeText(n: bigint, decimals: number): string {
  const step = 10n ** BigInt(Math.max(0, n.toString().length - 3));
  return fromUnits(((n + step - 1n) / step) * step, decimals);
}
