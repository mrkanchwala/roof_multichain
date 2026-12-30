// What the "Receive my USDC" box says about one transfer: how much arrives, and what receiving it costs (30 Dec).
import { ethToReceive, messageUsdc } from "../../chains/shared/evm-cctp";
import type { EvmNet } from "../../chains/shared/evm-cctp";
import type { LocalKind } from "../../chains/shared/local-wallet";

export type HomeDetail = {
  usdc6: bigint | null;
  kind: LocalKind;
  /** Ethereum only: the fee can be large there. null = not read, or another chain. */
  eth: { need: bigint; has: bigint } | null;
};

export async function homeDetail(net: EvmNet, kind: LocalKind, owner: string, message: string | null): Promise<HomeDetail> {
  return { kind, usdc6: message ? messageUsdc(message) : null, eth: kind === "evm" ? await ethToReceive(net, owner) : null };
}
