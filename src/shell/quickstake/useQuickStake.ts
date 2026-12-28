// The /stake page's state: which step the kept wallet is at, and what runs next (B66).
import { useCallback, useEffect, useRef, useState } from "react";
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { sayError } from "./errors";
import { coverPayer, fund, landed, makeWallet, openKept, sendSigned, stakeKept } from "./flow";
import { fill, T } from "./hq";
import { noteUnsaved } from "./link";
import { clearLink } from "./phoneLink";
import type { Return } from "./phoneLink";
import type { Payer, QuickPool } from "./pool";
import { sameWallet } from "./same";
import * as vault from "./vault";
import type { Kept } from "./vault";

/** The partner page or widget that opened this window (SDK openQuickStake): public facts only, never a word. */
function tellOpener(pool: string, address: string, covered: boolean): void {
  (window.opener as Window | null)?.postMessage({ type: "roof-staked", pool, address, covered }, "*");
}

export function useQuickStake(pool: QuickPool, payer: Payer, back: Return | null) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const running = useRef(false);
  const { address, kind, name, adopt } = payer;

  useEffect(() => {
    vault.kept(pool.id).then(setKept).catch((e) => setProblem(sayError(pool, e))).finally(() => setReady(true));
  }, [pool]);

  // The home page's reminder: from the first send until the user's own app holds the wallet.
  useEffect(() => {
    if (kept && kept.stage !== "made") noteUnsaved(pool.id, kept.backedUp ? null : kept.address);
  }, [kept, pool]);

  /** One thing at a time: a double click never starts a second send. */
  const run = useCallback(async (job: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await job();
    } catch (e) {
      setProblem(sayError(pool, e));
      setKept(await vault.kept(pool.id).catch(() => null));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [pool]);

  const start = (amount6: bigint) => run(async () => {
    if (!kind || !address) return;
    if (!(await pool.canAdd(address))) return setProblem(T.start.taken);
    setKept(await makeWallet(pool, kind, address, amount6));
  });

  const finish = useCallback((from: Kept) => run(async () => {
    const wallet = await openKept(pool, from);
    if (!wallet) throw new Error("STAKING_WALLET_MISSING");
    let now = from;
    if (now.stage === "funded") {
      setStep(from.kind === pool.native ? T.work.staking : fill(T.work.moving, { chain: pool.chain }));
      now = await stakeKept(pool, wallet, now, setStep);
    }
    setStep(T.work.adding);
    // The stake is in: a slow or failed "add" must never look like a failed stake. The panel's own step 2 takes over.
    const added = await coverPayer(pool, wallet, now).catch(() => ({ kept: now }));
    adopt(wallet);
    setKept(added.kept);
    tellOpener(pool.id, wallet.address, added.kept.stage === "added");
  }), [pool, run, adopt]);

  const send = () => kept && run(async () => {
    setKept(await fund(pool, { ...payer, address: sameWallet(address, kept.covered) ? kept.covered : address }, kept));
  });

  // Back from Phantom or Solflare on a phone: send what was signed there. Once, whatever renders again.
  const returned = useRef(back);
  useEffect(() => {
    const r = returned.current;
    if (!ready || !r) return;
    returned.current = null;
    void run(async () => {
      if (r.error) throw new Error(r.error);
      if (!r.signed || !kept || (kept.stage !== "made" && kept.stage !== "funding")) return;
      await sendSigned(pool, r.signed);
      setKept(await landed(pool, kept));
      clearLink();
    });
  }, [ready, kept, pool, run]);

  // Money that arrived is staked without another click, also after a reload.
  const stage = kept?.stage;
  useEffect(() => {
    if (kept && stage === "funded" && !problem) void finish(kept);
  }, [kept, stage, problem, finish]);

  // Coming back in the same browser: open the kept wallet, so its stake, claims and payouts are there at once.
  const local = name === LOCAL_NAME;
  const reopen = useCallback(() => kept && run(async () => {
    const wallet = await openKept(pool, kept);
    if (wallet) adopt(wallet);
  }), [kept, pool, run, adopt]);

  // The user's own app connected as the new wallet: it holds the key now, so our copy goes for good.
  useEffect(() => {
    if (!kept || kept.backedUp || local || !sameWallet(address, kept.address)) return;
    void vault.forgetWords(pool.id, kept.address).then(setKept);
  }, [kept, local, address, pool]);

  const again = () => run(async () => setKept(null));
  const readWords = useCallback(() => vault.readWords(pool.id), [pool]);
  return { kept, ready, busy, step, problem, local, start, send, finish, reopen, again, readWords };
}
