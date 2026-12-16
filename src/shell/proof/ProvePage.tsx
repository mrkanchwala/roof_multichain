import { useEffect, useState } from "react";

import { SiteFooter } from "../components/SiteFooter";
import type { ProofNet } from "./types";
import { ProofBox } from "./ProofBox";
import { confirmByCode, getChallenge } from "./api";
import type { Challenge } from "./api";
import { proofTarget } from "./target";

type Props = { code: string; apiBase: string; net: ProofNet };

/**
 * /prove/<code> (B52): the page a phone wallet opens inside its own browser. It shows only the covered
 * wallet's own send (never the staker), and the wallet confirms it in one tap. The staker's page, wherever
 * it is open, sees the wallet registered on its next check.
 */
export function ProvePage({ code, apiBase, net }: Props) {
  const [ch, setCh] = useState<Challenge | null>(null);
  const [state, setState] = useState<"loading" | "open" | "done" | "gone">("loading");

  useEffect(() => {
    getChallenge(apiBase, code).then(
      (c) => (setCh(c), setState("open")),
      () => setState("gone"),
    );
  }, [apiBase, code]);

  async function confirm(proofTx?: string | null): Promise<boolean> {
    const r = await confirmByCode(apiBase, code, proofTx);
    if (r.status !== "registered") return false;
    setState("done");
    return true;
  }

  return (
    <>
      <section className="dapp">
        <div className="wrap">
          <div className="dapp-shell">
            <div className="panel">
              {state === "loading" ? <div className="step-hint">Loading the check…</div> : null}
              {state === "gone" ? <Gone /> : null}
              {state === "done" ? <Done /> : null}
              {state === "open" && ch ? (
                <ProofBox target={proofTarget(ch)} net={net} confirm={confirm} onCancel={() => setState("gone")} />
              ) : null}
            </div>
          </div>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}

function Gone() {
  return <div className="step-warn-box">This check has expired or was already used. Add the wallet again on SAFU.</div>;
}

function Done() {
  return <div className="step-pending"><div className="k">Done. This wallet is covered.</div>You can close this page.</div>;
}
