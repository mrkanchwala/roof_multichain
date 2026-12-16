import { mainnet, sepolia } from "viem/chains";
import type { ProofNet } from "../../../shell/proof/types";
import { POOL, WALLET_CHAIN } from "./pool";
import { RPC_URL } from "./program";

/** The Solana USDC pool covers Solana, Ethereum and Stellar wallets (testnet ones while it is on devnet). */
export const PROOF_NET: ProofNet = {
  // The site's own relay, never the public devnet RPC: the live CSP blocks that host (B52 review).
  solana: { rpc: RPC_URL, walletChain: WALLET_CHAIN },
  evmChainId: { eth: mainnet.id, sepolia: sepolia.id },
  stellar: POOL.stellar,
};

export const PROOF_API_BASE = POOL.apiBase;
