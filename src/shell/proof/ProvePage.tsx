import { useEffect, useState } from "react";

import { SiteFooter } from "../components/SiteFooter";
import { SiteHeader } from "../components/SiteHeader";
import { HOME_PATH } from "../lib/links";
import { SITE } from "../lib/site";
import type { ProofNet } from "./types";
import { ProofBox } from "./ProofBox";
import { confirmByCode, getChallenge } from "./api";
import type { Challenge } from "./api";
import { poolParam, proofTarget } from "./target";

type Props = { code: string; apiBase: string; net: ProofNet };
type Resumed = { tx: string } | { error: string } | null;

/**
 * /prove/<code> (B52): the covered wallet's own send, opened from the staker's page, a QR code, or a wallet's
 * deeplink return (Phantom/Solflare come back here between their steps). It never shows the staker. The
 * staker's page, wherever it is open, sees the wallet covered on its next check.
 */
export function ProvePage({ code, apiBase, net }: Props) {
  const [ch, setCh] = useState<Challenge | null>(null);
  const [resumed, setResumed] = useState<Resumed>(null);
  const [state, setState] = useState<"loading" | "open" | "done" | "gone">("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const c = await getChallenge(apiBase, code).catch(() => null);
      if (cancelled) return;
      if (!c) return setState("gone");
      setCh(c);
      // A Phantom/Solflare return: carry the send on (step 1 opens the wallet again; step 2 gives the tx).
      if (new URLSearchParams(window.location.search).get("dl")) {
        const { resumeDeeplink } = await import("../wallet/deeplinkSession");
        const r = await resumeDeeplink(window.location.search, code, proofTarget(c), net, SITE.wallets, (h) => window.location.assign(h));
        if (cancelled) return;
        setResumed(r);
      }
      setState("open");
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase, code, net]);

  async function confirm(proofTx?: string | null): Promise<boolean> {
    const r = await confirmByCode(apiBase, code, proofTx);
    if (r.status !== "registered") return false;
    setState("done");
    return true;
  }

  return (
    <>
      <SiteHeader wallet={null} view="main" />
      <section className="dapp">
        <div className="wrap">
          <div className="dapp-shell">
            <div className="panel">
              <div>
                <div className="step-hint prove-context">Prove this wallet is yours to cover it on SAFU.</div>
                {state === "loading" ? <div className="step-hint">Loading the check…</div> : null}
                {state === "gone" ? <Gone /> : null}
                {state === "done" ? <Done /> : null}
                {state === "open" && ch ? (
                  <ProofBox target={proofTarget(ch)} net={net} pool={poolParam()} confirm={confirm} resumed={resumed} />
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}

const backHref = () => `${HOME_PATH}${window.location.search.includes("chain=") ? `?chain=${encodeURIComponent(poolParam() ?? "")}` : ""}`;

function Gone() {
  return (
    <div className="step-warn-box">
      This check has expired or was already used. Add the wallet again on SAFU. <a href={backHref()}>Back to SAFU</a>
    </div>
  );
}

function Done() {
  return (
    <div className="step-pending">
      <div className="k">Done. This wallet is covered.</div>
      <a className="primary-action proof-wallet" href={backHref()}>Back to SAFU</a>
    </div>
  );
}
