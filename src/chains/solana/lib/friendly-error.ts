/**
 * The Solana pool's error table for the shared matcher (shell/lib/friendly-error.ts, CIE H3, B42):
 * turns a raw wallet/backend/program error into one plain sentence a user can act on. Sources:
 *   - program errors: `PROGRAM_ERROR:<name>` from lib/program.ts, names from the IDL (PROGRAM_ERRORS);
 *   - backend reason codes: backend/colosseum_app.py (ACTION_HINTS);
 *   - wallet errors: rejections, missing SOL or USDC (PATTERNS);
 *   - the app's own messages, already plain English (OWN_MESSAGES).
 *
 * IMPORTANT: an unmatched error still falls through to a plain-English generic message at the
 * bottom, never to the raw string. A missing entry here is a worse message, not a leaked code.
 */

import { DAILY_LIMIT, OUR_SIDE, TRY_LATER, makeFriendlyError } from "../../../shell/lib/friendly-error";

export type { FriendlyError } from "../../../shell/lib/friendly-error";

const NETWORK_BUSY = `The network isn't responding right now. ${TRY_LATER}`;
const NO_LIQUIDITY = "The pool can't pay this out right now. Nothing was lost. Try again later.";

/** Program errors (IDL `errors`) a user can actually hit. Admin/oracle ones are left out on purpose:
 *  a user can't cause them, so they get OUR_SIDE. */
export const PROGRAM_ERRORS: Record<string, string> = {
  Paused: "The pool is paused right now. Try again later.",
  StakeOutOfRange: "That amount is outside the pool's stake limits shown above the box.",
  PoolCapExceeded: "The pool is full right now, so it can't take this stake.",
  AlreadyStaked: "This wallet already has a stake. Withdraw it first to stake a different amount.",
  AddressHasApprovedClaim: "This wallet was paid out by a claim, so it can't stake again. Use a new wallet.",
  StakeForfeited: "This stake was used to pay a claim, so there's nothing left to withdraw.",
  ClaimActive: "You can't withdraw while a claim on this stake is open.",
  ClaimQueuedForStake: "You can't withdraw while a claim on this stake is waiting in line.",
  PenaltyLockActive: "This stake is locked because its claim was cancelled. Manage stake shows until when.",
  InsufficientLiquidity: NO_LIQUIDITY,
  AmountNotPositive: "Enter an amount above zero.",
  NoPendingBacking: "You have no new backing waiting to mature.",
  BackingNotMature: "This backing hasn't finished maturing yet.",
  BackerWithdrawalPending: "You already asked to withdraw. Complete or cancel that request first.",
  BackerAmountExceedsBalance: "That's more than you have backed.",
  NoBackerWithdrawal: "There's no withdrawal request to complete.",
  CapitalNotFree: "Open claims need that money right now, so it stays in the pool until they're paid. Nothing is lost. Take out a smaller amount, or try again later.",
  StakeBelowMinimum: "What stays in your stake would be below the minimum. Take it all out instead, or take out less.",
  AmountExceedsStake: "That's more than your stake.",
  BeneficiaryIsPoolAccount: OUR_SIDE,
  StakeSuspended: "Payouts on this stake are on hold. Contact the ROOF team.",
  NoSuchQueuedClaim: "This claim isn't waiting in line anymore. Refresh the page.",
  QueueReleaseNotYetEligible: "The pool doesn't have room for this claim yet. It stays in line; try again later.",
  ClaimNotPending: "This claim has already moved past its waiting period.",
  TimeGateNotMet: "This claim's waiting period isn't over yet.",
  ClaimNotAwaitingApproval: "This claim isn't ready to approve.",
  ApprovalWindowExpired: "The time to approve this claim has run out.",
  ClaimStakeMismatch: "This claim belongs to a different stake. Connect the wallet you staked with.",
  ClaimNotActive: "This payout hasn't started yet.",
  ClaimFullyStreamed: "This payout has already been paid in full.",
  CooldownNotPassed: "Your payout hasn't started yet. There's a short wait after you approve a claim.",
  NothingVested: "Nothing new to collect yet. The payout builds up over time, so try again a bit later.",
  DailyOutflowCapReached: DAILY_LIMIT,
  ClaimAlreadyCompleted: "This payout has already been paid in full.",
  Insolvent: NO_LIQUIDITY,
  NothingToClaim: "There's no yield to take yet.",
  WrongBeneficiary: OUR_SIDE,
  NothingToCollectYet: "Nothing is ready to collect yet. Your withdrawal is paid out a little each day, so try again tomorrow.",
  BackerCapitalNotFree: "Open claims need that money right now, so it stays in the pool until they're paid. Nothing is lost. Try again later.",
  TooManyPendingDeposits: "You have the most new backing deposits that can wait at once. Wait for one to start counting, then add more.",
  VenueUnavailable: `The pool's lending venue isn't available right now. ${TRY_LATER}`,
  UpkeepAccountsMissing: `The pool was busy and moved while this was sent. ${TRY_LATER}`,
};

/** Backend reason codes and fixed phrases (colosseum_app.py), matched as substrings. */
const ACTION_HINTS: Record<string, string> = {
  // Kamino refused a deposit or withdrawal the pool made (lib/program.ts explain).
  VENUE_REFUSED: "The pool's lending venue couldn't move the money for this right now. Nothing was lost. Try again later, or try a smaller amount.",
  NO_USDC_ACCOUNT: "This wallet has no USDC account yet. Receive any amount of USDC to it first, then try again.",
  STAKER_WALLET: "A covered wallet can't be your payout wallet. Stake from a separate wallet and cover the ones that hold your money.",
  WALLET_INVALID: "That isn't a valid address for the chain you picked. Check it and try again.",
  CHAIN_UNSUPPORTED: "Covered wallets can be on Solana, Ethereum or Stellar only.",
  WALLET_NOT_COVERED:
    "That wallet isn't one of your covered wallets, or wasn't added before this happened. Covered wallets have to be added before anything happens to them.",
  SCAN_FAILED: "We couldn't check that transaction right now. Try again in a moment.",
  NEEDS_HUMAN_REVIEW: "A person needs to check this one. Trying again won't change it. Message the ROOF team.",
  VERDICT_NOT_ELIGIBLE: "This transaction doesn't look like a covered loss.",
  LOSS_UNAVAILABLE: "We couldn't work out how much was lost in that transaction.",
  PRICE_UNAVAILABLE: "We couldn't get a reliable price right now. Try again shortly.",
  HACK_TIME_UNAVAILABLE: "We couldn't read when this transaction happened. Check the transaction ID and try again.",
  TIER_UNASSESSABLE: "We couldn't check this wallet's history right now. Try again shortly.",
  WALLET_INELIGIBLE: "This wallet didn't have enough history before the theft to be covered, so this loss can't be paid.",
  "Signature expired": "The request took too long, or your device's clock is off. Try again.",
  "Signature does not match": "That signature doesn't match your payout wallet. Connect that wallet and try again.",
  TooManyWallets: "You've already added the most wallets you can cover.",
  WalletTaken: "This wallet is already covered by someone else.",
  NoActiveStake: "Stake first, then add the wallets you want covered.",
  StakeForfeited: "This stake already paid a claim.",
  CHAIN_UNAVAILABLE: NETWORK_BUSY,
  STAKE_READ_FAILED: NETWORK_BUSY,
  // The pool refused the relayer's send (B52, 18 Dec): never "network busy". A named program error
  // is matched in special(); anything else is our fault, not the network's.
  BROADCAST_FAILED: OUR_SIDE,
  DEPOSIT_HELD: "Your USDC crossed the bridge, but the pool didn't take it. It's safe in your ROOF account: send it home from this page.",
  DEPOSIT_FAILED: "Your USDC crossed the bridge but couldn't be added to the pool. It's safe. Message the ROOF team and we'll finish it.",
  DEPOSIT_EXPIRED: "Circle never confirmed this transfer. If the USDC left your wallet, message the ROOF team.",
  DEPOSIT_SLOW: "Your transfer is taking longer than usual. It carries on by itself. Check back in a few minutes and don't send it again.",
  "Pool not available": `The pool is being updated. ${TRY_LATER}`,
  "another cluster": OUR_SIDE,
};

/** Wallet and network errors, which have no fixed code. Checked after the codes above. */
const PATTERNS: [RegExp, string][] = [
  [/user rejected|reject.*request|declined|denied/i, "Request was declined in the wallet."],
  [/insufficient usdc/i, "Not enough USDC in this wallet."],
  [/insufficient lamports|no record of a prior credit|insufficient funds/i, "Not enough SOL in this wallet to pay the network fee."],
  [/blockhash not found|block height exceeded/i, "This took too long to sign. Try again."],
  [/failed to fetch|networkerror|load failed/i, "We couldn't reach ROOF. Check your connection and try again."],
  // The API answered, so the connection is fine: a 5xx is a fault on ROOF's side.
  [/request failed \(5\d\d\)/i, OUR_SIDE],
];

// Messages this app throws itself, already written for a user: shown as-is.
const OWN_MESSAGES = [
  "Connect a",
  "Connect the",
  "No Solana wallet found",
  "Wrong network",
  "The wallet returned",
  "This wallet",
  "The transaction",
  "The pool",
  "Stake first",
  "Your ",
  "You don't",
  "Enter ",
  "Too many transactions",
  "The same transaction",
  "No transactions given",
];

/** Program errors. Refusals arrive as a bare code (B50, 1 Dec), so no backend detail is parsed here. */
function special(raw: string): string | undefined {
  const program = /PROGRAM_ERROR:(\w+)/.exec(raw) ?? /BROADCAST_FAILED: (\w+) \(\d+\)/.exec(raw);
  return program ? (PROGRAM_ERRORS[program[1]] ?? OUR_SIDE) : undefined;
}

export const toFriendlyError = makeFriendlyError({ own: OWN_MESSAGES, special, hints: ACTION_HINTS, patterns: PATTERNS });
