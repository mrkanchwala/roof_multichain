import { useEffect, useState } from "react";
import type { AppClient } from "./client";
import { roofAccountFor } from "./crosschain";
import type { Mode } from "./crosschain";

/** The address the pool knows this user by, for staking or for backing.
 *  Stellar wallet: the wallet itself. EVM/Solana wallet: its safu-account from that mode's adapter
 *  (deterministic, so it's known before the first deposit creates it). `failed`: it couldn't be read; a new
 *  `retry` asks again. */
export function useStaker(client: AppClient, mode: Mode, retry = 0): { address: string | null; crossChain: boolean; failed: boolean } {
  const [failed, setFailed] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const crossChain = client.kind === "evm" || client.kind === "solana";

  useEffect(() => {
    setAccount(null);
    setFailed(false);
  }, [client.kind, client.address, mode]);
  useEffect(() => {
    let cancelled = false;
    if ((client.kind === "evm" || client.kind === "solana") && client.address) {
      roofAccountFor(client.kind, client.address, mode)
        .then((a) => {
          if (cancelled) return;
          setAccount(a);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
    }
    return () => {
      cancelled = true;
    };
  }, [client.kind, client.address, mode, retry]);

  if (client.kind === "stellar") return { address: client.address, crossChain: false, failed: false };
  return { address: crossChain ? account : null, crossChain, failed: crossChain && failed && !account };
}
