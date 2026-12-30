// The /stake page's state: which step the kept wallet is at, and what runs next (B66).
import { useCallback, useEffect, useRef, useState } from "react";
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { alone } from "./alone";
import { tellAsks } from "./asking";
import type { Ask } from "./asking";
import { sayError } from "./errors";
import { coverPayer, fund, landed, makeWallet, openKept, sendSigned, stakeKept } from "./flow";
import { fill, Q, T } from "./hq";
import { forgetFree } from "../components/StakeElsewhere";
import { noteFor, noteWallet } from "./link";
import { clearLink, dropUnsigned } from "./phoneLink";
import type { Return } from "./phoneLink";
import type { Payer, QuickPool } from "./pool";
import { proveHeld } from "./prove";
import { sameWallet } from "./same";
import { inUsersApp } from "../../keys/protocol";
import * as keys from "./keys";
import type { Kept } from "./keys";

/** The partner page or widget that opened this window (SDK openQuickStake): public facts only, never a word. */
function tellOpener(pool: string, address: string, covered: boolean): void {
  (window.opener as Window | null)?.postMessage({ type: "roof-staked", pool, address, covered }, "*");
}

export function useQuickStake(pool: QuickPool, payer: Payer, back: Return | null, covered: number | null, onCovered: () => void) {
  const tellPanel = useRef(onCovered);
  tellPanel.current = onCovered;
  const [kept, setKept] = useState<Kept | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  /** The approval of the running send; null = the wallet wasn't asked yet. */
  const [ask, setAsk] = useState<Ask | null>(null);
  const [wrong, setWrong] = useState<{ text: string; of: string | null } | null>(null);
  /** The stake is in but the wallet that paid isn't covered: why, or "" when it just isn't yet. null = nothing to say. */
  const [notCovered, setNotCovered] = useState<string | null>(null);
  /** Staked in this visit, and the pool's own step hasn't shown it yet. */
  const [justStaked, setJustStaked] = useState(false);
  const stakeSeen = useCallback(() => setJustStaked(false), []);
  const running = useRef(false);
  const { address, kind, name, adopt } = payer;
  const connected = useRef(address);
  connected.current = address;
  const setProblem = useCallback((text: string | null) => setWrong(text === null ? null : { text, of: connected.current }), []);

  /** The key page didn't answer: whether a wallet is kept here is not known, so nothing may start. */
  const [unopened, setUnopened] = useState<string | null>(null);
  const load = useCallback(() => {
    setUnopened(null);
    keys.open(pool.id).then((k) => { setKept(k); setReady(true); }).catch((e) => setUnopened(sayError(pool, e) ?? T.errors.KEYS_DOWN));
  }, [pool]);
  useEffect(load, [load]);

  // What the home page says, and whether it opens quick stake, while this wallet isn't finished with.
  useEffect(() => { if (kept) noteWallet(pool.id, noteFor(kept)); }, [kept, pool]);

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
      setKept(await keys.kept(pool.id).catch(() => null));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [pool, setProblem]);

  /** The same, and in this tab only: for everything that moves money. */
  const runAlone = useCallback((job: () => Promise<void>) => run(() => alone(pool.id, job)), [pool, run]);

  /** `made`: the new wallet is there. Not called when something stopped it, so the amount stays on screen. */
  const start = (amount6: bigint, made: () => void) => runAlone(async () => {
    if (!kind || !address) return;
    if (!(await pool.canAdd(address))) return setProblem(T.start.taken);
    dropUnsigned();
    setKept(await makeWallet(pool, kind, address, amount6));
    made();
  });

  /** The key page's box found the right address: read what it wrote. */
  const imported = useCallback(() => run(async () => {
    if (kept) setKept(await keys.current(pool.id, kept.address));
  }), [kept, pool, run]);

  /** The wallet whose cover was tried in this visit: a reload tries once more, never in a loop. */
  const tried = useRef<string | null>(null);
  const finish = useCallback((from: Kept) => runAlone(async () => {
    const back = from.stage === "staked"; // the stake went in earlier; only the covered wallet is missing
    tried.current = from.address;
    const wallet = await openKept(pool, from);
    if (!wallet) throw new Error("STAKING_WALLET_MISSING");
    let now = from;
    if (now.stage === "funded") {
      setStep(from.kind === pool.native ? T.work.staking : fill(T.work.moving, { chain: pool.chain }));
      now = await stakeKept(pool, wallet, now, setStep);
    }
    setStep(T.work.adding);
    // The stake is in: a slow or failed "add" must never look like a failed stake. The panel's own step 2 takes over.
    let why = "";
    const added = await coverPayer(pool, wallet, now, back ? 1 : Q.cover.tries).catch((e: unknown) => {
      why = sayError(pool, e) ?? "";
      return { kept: now };
    });
    setNotCovered(added.kept.stage === "added" ? null : why); // said next to the stake, never swallowed (30 Dec)
    forgetFree(pool.apiBase, now.covered);
    if (added.kept.stage === "added") tellPanel.current(); // the same wallet stays connected: nothing else re-reads the count
    if (!back) setJustStaked(true);
    adopt(wallet);
    setKept(added.kept);
    tellOpener(pool.id, wallet.address, added.kept.stage === "added");
  }), [pool, runAlone, adopt]);

  // A phone's wallet app takes over the page, and its answer may open in a new tab: this one must not hold the lock.
  const send = () => kept && (payer.leavesPage ? run : runAlone)(async () => {
    setAsk(null);
    const from = { ...payer, address: sameWallet(address, kept.covered) ? kept.covered : address };
    setKept(await fund(pool, tellAsks(from, kept.feeTx ? 1 : 0, setAsk), kept));
  });

  // Back from Phantom or Solflare on a phone: send what was signed there. Once, whatever renders again.
  const returned = useRef(back);
  useEffect(() => {
    const r = returned.current;
    if (!ready || !r) return;
    returned.current = null;
    void runAlone(async () => {
      if (r.error) throw new Error(r.error);
      if (!r.signed || !kept || (kept.stage !== "made" && kept.stage !== "funding")) return;
      setAsk({ n: 1, open: false }); // approved in the wallet's app
      await sendSigned(pool, kept, r.signed);
      setKept(await landed(pool, kept));
      clearLink();
    });
  }, [ready, kept, pool, runAlone]);

  // Money that arrived is staked without another click, also after a reload. An imported wallet that is staked but whose
  // payer isn't covered yet is taken up again too: the user has nothing left to save.
  const stage = kept?.stage;
  const uncovered = stage === "staked" && !!kept?.imported && !kept.backedUp && tried.current !== kept.address;
  /** Another wallet is connected now: what went wrong for the last one isn't about it. Money on its way, or a cover still
   *  missing, always is: hidden, the page would wait for ever without a retry. */
  const problem = wrong && (stage === "funded" || uncovered || !wrong.of || !address || sameWallet(wrong.of, address)) ? wrong.text : null;
  useEffect(() => {
    if (kept && (stage === "funded" || uncovered) && !wrong) void finish(kept);
  }, [kept, stage, uncovered, wrong, finish]);

  // The user added a wallet by hand in step 2: it may be the one we couldn't add. Only for the kept wallet's own count:
  // another wallet's higher count would open the kept one over it.
  const counted = useRef(covered);
  useEffect(() => {
    const more = (covered ?? 0) > (counted.current ?? 0);
    counted.current = covered;
    if (more && kept && notCovered !== null && sameWallet(address, kept.address)) void finish(kept);
  }, [address, covered, kept, notCovered, finish]);

  // Coming back in the same browser: open the kept wallet, so its stake, claims and payouts are there at once.
  const local = name === LOCAL_NAME;
  const reopen = useCallback(() => kept && run(async () => {
    const wallet = await openKept(pool, kept);
    if (wallet) adopt(wallet);
  }), [kept, pool, run, adopt]);

  // The user's own app connected as the new wallet: once it has signed, it holds the key and our copy goes for good.
  const unproven = !!kept && !inUsersApp(kept) && !local && sameWallet(address, kept.address);
  const [saved, setSaved] = useState(false);
  const prove = async () => {
    if (!kept) return;
    setKept(await proveHeld(payer, kept, pool.net.stellar.passphrase));
    setSaved(true);
  };

  const again = () => run(async () => {
    noteWallet(pool.id, null);
    setKept(null);
  });
  return { kept, uncovered, imported, justStaked, stakeSeen, ready, unopened, load, busy, ask, step, problem, failed: !!wrong, notCovered, local, unproven, saved, start, send, finish, reopen, prove, again };
}
