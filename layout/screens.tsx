// B52 layout check (test-only, never shipped): every screen of the Stake tab's sign-in, cover and proof
// steps, drawn by the REAL components with the site's REAL CSS, one screen per address (?screen=<name>).
// layout/check.mjs loads each one at phone and desktop size. A screen that needs a wallet extension names
// it in `ext` (check.mjs puts a fake one in the page first); `click` is a button the check presses before
// the screenshot. The wiring between screens (which screen follows which) is the founder's iPhone test.
import { StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "../src/shell/index.css";
import {
  AddAnotherLink, AddWalletForm, CopyButton, CoverFoldedStep, CoverLockedStep, CoverOpenStep, StakeDoneStep,
  StakeManageStep, StakeOpenStep, StepStats, WalletMsg, coverRows, coverStatus, shortAddr,
} from "../src/shell/components/StakeSteps";
import type { CoverRow } from "../src/shell/components/StakeSteps";
import { ProofBox } from "../src/shell/proof/ProofBox";
import type { ProofTarget } from "../src/shell/proof/types";
import { PROOF_NET } from "../src/chains/stellar/lib/proofNet";
import { CHAINS } from "../src/chains/stellar/lib/network";

type Ext = "stellar" | "evm" | "solana";
type Screen = { name: string; ext?: Ext[]; click?: string; canary?: boolean; body: () => ReactNode };

const MAX = 5;
const STAKER = "GCKFBEIYV2U22IO2BJ4KVJOIP7XPWQGQFKKWXR6DOSJBV7STMAQSMTGG";
const EVM = "0x9a3f2c41d7e8b05c6f1a2b3c4d5e6f708192a3b4";
const SOL = "7ggVhS3kq9Xz2mN4pQ8rT1uV6wY5aB3cD7eF9gH2jK4L";
const XLM = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
// A fixed time: the screenshot must not change from run to run.
const EXPIRES = 1_800_000_000;
const CODE = "a0000000000000000000000000000002";

const TABS = ["Stake", "Back the pool", "File a claim", "Collect payout"]; // App.tsx TABS (not exported)
const STATS = [
  { k: "Pool cap", v: "$250,000" }, { k: "Total staked", v: "12,480.00 USDC" },
  { k: "Stakers", v: 37 }, { k: "Yield so far", v: "+1.84%" },
];
const evmLabel = CHAINS[0].label;
const nop = () => undefined;
const no = async () => false;

function target(chain: ProofTarget["chain"], wallet: string, amount: string, asset: string): ProofTarget {
  return { chain, wallet, amount, asset, code: CODE, expiresAt: EXPIRES };
}

/** The Stake tab as App.tsx draws it: tabs, then the panel's steps (left) and the pool numbers (right). */
function Tab({ children }: { children: ReactNode }) {
  return (
    <section className="dapp">
      <div className="wrap">
        <div className="dapp-shell">
          <div className="tabs">
            {TABS.map((t, i) => <button key={t} className={`tab${i === 0 ? " active" : ""}`}>{t}</button>)}
          </div>
          <div className="panel">
            <div>{children}</div>
            <div><StepStats items={STATS} /></div>
          </div>
        </div>
      </div>
    </section>
  );
}

const staked = <StakeDoneStep title="Staked 250.00 USDC" onManage={nop} />;

function rowsOf(known: CoverRow[], count: number | null) {
  return coverRows(known, count).rows;
}

function Cover({ count, known = [], children }: { count: number | null; known?: CoverRow[]; children?: ReactNode }) {
  return (
    <CoverOpenStep done={count !== null && count > 0} status={coverStatus(true, count, MAX)} count={count}
      rows={rowsOf(known, count)}>
      {children}
    </CoverOpenStep>
  );
}

function Form({ busy = false, value = "" }: { busy?: boolean; value?: string }) {
  return (
    <AddWalletForm chains={CHAINS} chain={CHAINS[0].id} setChain={nop} value={value} setValue={nop}
      placeholder="Wallet address on that chain" busy={busy} onAdd={nop} max={MAX} where="on any chain" />
  );
}

function Proof({ t }: { t: ProofTarget }) {
  return <ProofBox target={t} net={PROOF_NET} pool={null} confirm={no} onCancel={nop} />;
}

const KNOWN: CoverRow[] = [
  { key: "a", label: evmLabel, addr: shortAddr(EVM) },
  { key: "b", label: "Solana", addr: shortAddr(SOL) },
  { key: "c", label: "Stellar", addr: shortAddr(XLM) },
  { key: "d", label: evmLabel, addr: "…a3b4" },
  { key: "e", label: "Solana", addr: "…jK4L" },
];

export const SCREENS: Screen[] = [
  { name: "stake-open", body: () => (
    <>
      <StakeOpenStep range="$10–$5,000" amount="" setAmount={nop} unit="USDC" canStake={false} running={false}
        label="Stake" onStake={nop} status={null} />
      <CoverLockedStep status={coverStatus(false, 0, MAX)} ended={false} />
    </>
  ) },
  { name: "stake-open-crosschain", body: () => (
    <>
      <StakeOpenStep range="$10–$5,000" amount="250" setAmount={nop} unit="USDC" canStake running
        label="Stake via Circle" onStake={nop}
        status={<div className="ramp-disclosure" style={{ marginTop: 8 }}>Step 2 of 3: Circle is moving your USDC to Stellar. This takes about 20 minutes.</div>}>
        <div className="step-hint">Your USDC crosses to Stellar on Circle's bridge and your own safu-account stakes it. USDC in your wallet: 1,250.00.</div>
      </StakeOpenStep>
      <CoverLockedStep status={coverStatus(false, 0, MAX)} ended={false} />
    </>
  ) },
  { name: "cover-first", body: () => <>{staked}<Cover count={0}><Form /></Cover></> },
  { name: "cover-first-message", body: () => (
    <>{staked}<Cover count={0}><Form /><WalletMsg text="Wallet window closed. Sign once to add covered wallets for 30 minutes; it moves no funds." /></Cover></>
  ) },
  { name: "cover-adding", body: () => <>{staked}<Cover count={0}><Form busy value={EVM} /></Cover></> },
  { name: "cover-checking", body: () => <>{staked}<Cover count={null} known={KNOWN.slice(0, 2)} /></> },
  { name: "cover-two", body: () => (
    <>{staked}<Cover count={2} known={KNOWN.slice(0, 2)}><AddAnotherLink onClick={nop} /></Cover></>
  ) },
  { name: "cover-unnamed", body: () => (
    <>{staked}
      <Cover count={3} known={KNOWN.slice(0, 1)}>
        <div className="step-hint"><button className="step-link inline">Show addresses</button></div>
        <div className="step-hint">Sign once to see the last 4 characters. Only you can see them.</div>
        <AddAnotherLink onClick={nop} />
      </Cover>
    </>
  ) },
  { name: "cover-full", body: () => <>{staked}<Cover count={MAX} known={KNOWN} /></> },
  { name: "manage", body: () => (
    <>
      <StakeManageStep onClose={nop} rows={[
        { k: "Staked", v: "250.00 USDC" },
        { k: "Withdrawable now", v: "254.61 USDC (+1.84%)" },
        { k: "Your safu-account (Stellar)", v: <span className="addr-copy"><span title={STAKER}>{shortAddr(STAKER)}</span><CopyButton text={STAKER} /></span> },
      ]}>
        <button className="secondary-action" style={{ width: "100%", marginTop: 8 }}>Take 4.61 USDC yield, keep my stake</button>
        <button className="secondary-action" style={{ width: "100%", marginTop: 8 }}>Withdraw to my wallet</button>
        <div className="step-warn">Withdrawing ends cover for all your wallets.</div>
      </StakeManageStep>
      <CoverFoldedStep done status={coverStatus(true, 2, MAX)} />
    </>
  ) },
  // The proof step, per chain: no wallet in this browser (phone: "Open in" links; desktop: copy and send).
  { name: "proof-evm-no-wallet", body: () => <>{staked}<Cover count={0}><Proof t={target("eth", EVM, "0.0000000000000123", "ETH")} /></Cover></> },
  { name: "proof-solana-no-wallet", body: () => <>{staked}<Cover count={0}><Proof t={target("solana", SOL, "0.000001234", "SOL")} /></Cover></> },
  { name: "proof-stellar-no-wallet", body: () => <>{staked}<Cover count={0}><Proof t={target("stellar", XLM, "0.0000123", "XLM")} /></Cover></> },
  // With extensions (desktop): one button each, long wallet names included.
  { name: "proof-evm-extensions", ext: ["evm"], body: () => <>{staked}<Cover count={1} known={KNOWN.slice(1, 2)}><Proof t={target("eth", EVM, "0.0000000000000123", "ETH")} /></Cover></> },
  { name: "proof-solana-extensions", ext: ["solana"], body: () => <>{staked}<Cover count={0}><Proof t={target("solana", SOL, "0.000001234", "SOL")} /></Cover></> },
  { name: "proof-stellar-extension", ext: ["stellar"], body: () => <>{staked}<Cover count={0}><Proof t={target("stellar", XLM, "0.0000123", "XLM")} /></Cover></> },
  // The extension is on another account: the box says which one to switch to (the fake answers another one).
  { name: "proof-evm-wrong-account", ext: ["evm"], click: "Send from MetaMask",
    body: () => <>{staked}<Cover count={0}><Proof t={target("eth", EVM, "0.0000000000000123", "ETH")} /></Cover></> },
  // The check's own proof that it can see an overlap: the 14 Dec phone bug (inline "Open in" links) and
  // two boxes on top of each other. check.mjs fails the run if it finds nothing here.
  { name: "canary-overlap", canary: true, body: () => (
    <>{staked}
      <div className="step-pending">
        {["MetaMask", "Trust Wallet", "Coinbase Wallet"].map((n) => (
          <a key={n} className="primary-action" style={{ display: "inline", width: "100%", marginTop: 8 }} href="#x">Open in {n}</a>
        ))}
        <div style={{ position: "relative", height: 48 }}>
          <button className="secondary-action" style={{ position: "absolute", left: 0, top: 0 }}>First button</button>
          <button className="secondary-action" style={{ position: "absolute", left: 20, top: 6 }}>Second button</button>
        </div>
      </div>
    </>
  ) },
];

declare global {
  interface Window { __layoutScreens?: { name: string; ext: Ext[]; click: string | null; canary: boolean }[] }
}

window.__layoutScreens = SCREENS.map((s) => ({ name: s.name, ext: s.ext ?? [], click: s.click ?? null, canary: !!s.canary }));
const name = new URLSearchParams(window.location.search).get("screen");
const screen = SCREENS.find((s) => s.name === name);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {screen ? <Tab>{screen.body()}</Tab> : <pre id="screens">{SCREENS.map((s) => s.name).join("\n")}</pre>}
  </StrictMode>,
);
