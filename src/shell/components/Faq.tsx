import type { ReactNode } from "react";
import { DetailsLayout } from "./DetailsLayout";
import { SITE } from "../lib/site";
import { FAQ_ANSWER, LINKS, PAGE_PATH } from "../lib/links";

const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;

// Answers are always open (no accordion) so ctrl+F and search engines see all of them.
// One FAQ for every pool and chain (founder 16 Nov): no chain, asset or vendor names, no pool numbers except the
// 15x ceiling. Each pool's own limits show in its app.
type Item = { key: string; q: string; a: ReactNode; id?: string };

const GROUPS: { id: string; title: string; items: Item[] }[] = [
  {
    id: "faq-basics",
    title: "Basics",
    items: [
      {
        key: "what",
        q: "What is ROOF?",
        a: `ROOF is a shared pool that pays you back if crypto is stolen from a wallet you registered. You stake into a pool and choose the wallets you want covered. If crypto is stolen from one of them, the pool pays you automatically, up to ${SITE.hero.max_multiple} your stake, by rules fixed in advance. It covers private wallets, treasury wallets and AI agent wallets. Smart contract exploits come after the audit.`,
      },
      {
        key: "losses",
        q: "What kind of theft is covered?",
        a: (
          <>
            Crypto stolen from a covered wallet. Paid today:
            <ul>
              <li>Phishing: you signed something on a fake site or app</li>
              <li>A bad token approval or permit</li>
              <li>A stolen private key or seed phrase</li>
              <li>A sandwich attack on your swap</li>
              <li>A lookalike-address scam, when the chain shows someone planted the lookalike</li>
              <li>A smart-account takeover (EIP-7702)</li>
              <li>Control of the wallet handed to a thief</li>
              <li>AI agent wallets robbed in any of these ways</li>
            </ul>
            Stolen coins still count if the thief swapped or bridged them, and a bridged one gets a quick check by a
            person first. Each pool lists the chains and coins it covers in its app.
          </>
        ),
      },
      {
        key: "notCovered",
        q: "What isn't covered?",
        a: "Balances an exchange or app holds for you, NFTs, memecoins and coins the pool doesn't list, transfers you were forced to make, payments an AI agent was tricked into sending, and balances hidden inside privacy pools.",
      },
      {
        key: "protocolHacks",
        q: "Do you cover smart contract exploits?",
        a: "Not yet: a pool where protocols cover smart contract exploits comes after the audit. Our scanner already detects six kinds today: oracle price manipulation, admin key abuse, a break in a pool's math, a flash loan used to take over governance, a stolen admin key used on the contract, and a fake bridge message. A protocol can stake now and cover its treasury and hot wallets like anyone else.",
      },
      {
        key: "decides",
        q: "Who decides whether I get paid?",
        a: "The rules decide: our scanner checks the transaction on the chain it happened on, the oracle signs the result, and the pool contract checks that signature against its own limits before anything moves. The same transaction gets the same answer every time, and nobody votes on it. Most claims pay automatically. A claim the data can't settle goes to a person on the team, instead of being paid or refused on a guess.",
      },
    ],
  },
  {
    id: "faq-staking",
    title: "Staking",
    items: [
      {
        key: "howStake",
        q: "How do I stake?",
        a: "Open the Stake tab, enter an amount and connect the wallet you want covered. It pays for the stake and becomes your first covered wallet. The Stake tab shows the pool's current limits.",
      },
      {
        id: FAQ_ANSWER.whichWallet,
        key: "whichWallet",
        q: "Which wallet should I stake from?",
        a: "The wallet you want covered. Your stake goes into a new payout wallet, made in your browser, and payouts and withdrawals land there. A thief who gets into your covered wallet can't touch it. Before any money moves, you import it into your wallet app with its 12 words or private key, and type the end of its address to show it's there. Keep a copy somewhere safe: ROOF never sees them, so if you lose them, nobody can recover the stake or a payout.",
      },
      {
        id: FAQ_ANSWER.addCovered,
        key: "addCovered",
        q: "How do I add the wallets I want covered?",
        a: "The wallet you paid from is added for you. To add more, paste their addresses, up to 3 wallets in all. Right after staking that needs no approval; later, connect your payout wallet and approve once; the chain is read from each address. To show a wallet is yours, it sends a tiny amount to itself and we look for that transaction, or it needs no send if it has sent funds to your payout wallet before. You never sign a message with the covered wallet. Your payout wallet can't be one of its own covered wallets.",
      },
      {
        key: "withdraw",
        q: "Can I withdraw my stake?",
        a: "Yes, whenever there's no claim open or waiting on it. Connect your payout wallet, not the covered one: it controls the stake, and the money lands there. Withdrawing everything ends your cover. If you stake again, the waiting time before a claim can pay out starts over.",
      },
      {
        key: "yield",
        q: "Is there any yield on my stake?",
        a: "Yes. The pool keeps some funds on hand and can lend the rest on an established lending market. By default the yield on your own stake goes to you, and you'll see it in the Stake tab. Lending carries that market's own smart-contract risk.",
      },
    ],
  },
  {
    id: "faq-claims",
    title: "Claims and payouts",
    items: [
      {
        key: "amount",
        q: "How much can I get paid?",
        a: "Up to 15 times your stake for a Tier A wallet, 10 times for Tier B and 5 times for Tier C, and never more than you actually lost. Each covered wallet's tier comes from its own history, so older, steadier wallets rank higher. These are ceilings: the payout is the smaller of the ceiling and your real loss.",
      },
      {
        key: "file",
        q: "How do I file a claim?",
        a: "Open the File a claim tab within the pool's claim window and paste the theft transaction. If you were hit more than once, put every theft transaction in the same claim.",
      },
      {
        key: "refused",
        q: "What if my claim is refused?",
        a: "Ask for a human review in the claim tab. A person on the team looks at it and replies on Telegram.",
      },
      {
        key: "howLong",
        q: "How long until I'm paid?",
        a: "A claim on a new stake is recorded at its full amount and held until the stake has been in the pool long enough. After that you approve the claim yourself, a short cooldown runs, and the payout streams to you, which you collect in the Collect payout tab. Payouts are automatic: nobody votes on them.",
      },
      {
        key: "payoutWhere",
        q: "Where does the payout go?",
        a: "To your payout wallet, the one that holds your stake. Connect it to file the claim and to collect. If that wallet is on a different chain from the pool, the last step is a receive transaction you approve in your own wallet.",
      },
      {
        key: "afterPaid",
        q: "What happens to my stake after a claim is paid?",
        a: "One stake covers one claim, so it's used up, even if the payout came in under the ceiling. A payout wallet that has had a claim paid can't stake again.",
      },
    ],
  },
  {
    id: "faq-security",
    title: "Security",
    items: [
      {
        key: "safe",
        q: "Is ROOF safe to use?",
        a: "Each pool contract has its own test suites and fuzz testing, and the design choices we already know about are written up for the auditors. Audit reports will be linked here. Your keys never leave your wallet, and a pool only pays out against a signed, rule-checked result.",
      },
      {
        key: "someoneElse",
        q: "Can someone else claim for my wallet?",
        a: "No, because a claim can only name a wallet that was registered to your stake before the theft happened, so citing someone else's public theft afterwards gets nothing.",
      },
      {
        key: "keys",
        q: "Who holds the keys?",
        a: "You hold your own wallets' keys, and ROOF never asks for them. The oracle key that signs claim results sits in a cloud key-management service and never leaves it, and a few admin actions, such as cancelling a claim found to be fraudulent, need two separate keys to sign.",
      },
      {
        key: "fake",
        q: "What happens if someone files a fake claim?",
        a: "Staged thefts, and thefts linked back to the person claiming, are refused. A fake that gets through can be cancelled with two keys. If its payout had already started, the stake behind it is locked for a year.",
      },
      {
        key: "guarantee",
        q: "Is a payout guaranteed?",
        a: "No payout is guaranteed. Payouts follow the rules, and a scanner can be fooled, so every approved claim has a cooldown in which the team can cancel one found to be fake.",
      },
    ],
  },
  {
    id: "faq-other",
    title: "Other",
    items: [
      {
        key: "back",
        q: 'What does "Back the pool" mean?',
        a: "Backers add funds that help the pool pay large claims on time, without registering any wallets of their own. Backing matures after a short period and can then be withdrawn. Backers always get back exactly what they put in, but only money that open claims don't need.",
      },
      {
        key: "dapp",
        q: "I run a consumer dApp or platform. Can we use ROOF?",
        a: (
          <>
            Yes, you can run a ROOF pool under your own name for your own users. See{" "}
            <a href={PAGE_PATH.protocols}>For protocols</a>
            .
          </>
        ),
      },
      {
        key: "ask",
        q: "Where can I ask something else?",
        a: (
          <>
            Message us on{" "}
            <a href={LINKS.telegram} {...EXT}>
              Telegram
            </a>{" "}
            or{" "}
            <a href={LINKS.x} {...EXT}>
              X
            </a>
            , or send us a note through the{" "}
            <a href={LINKS.feedback} {...EXT}>
              feedback form
            </a>
            .
          </>
        ),
      },
    ],
  },
];

export function Faq({ onBack }: { onBack: () => void }) {
  return (
    <DetailsLayout
      sections={GROUPS.map((g) => ({ id: g.id, label: g.title }))}
      cross={{ label: "Read the whitepaper →", href: PAGE_PATH.whitepaper }}
      onBack={onBack}
    >
      <div className="wp-head">
        <h1>Questions</h1>
        <div className="sub-line">Staking, claims, payouts and security, in plain terms.</div>
      </div>
      {GROUPS.map((g) => (
        <div className="slide faq-group" id={g.id} key={g.id}>
          <h2>{g.title}</h2>
          {g.items.map((it) => {
            return (
              <div className="faq-item" key={it.key} id={it.id ? `faq-a-${it.id}` : undefined}>
                <h3>{it.q}</h3>
                <div className="faq-answer">{it.a}</div>
              </div>
            );
          })}
        </div>
      ))}
    </DetailsLayout>
  );
}
