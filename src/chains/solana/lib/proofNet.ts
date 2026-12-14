import { mainnet, sepolia } from "viem/chains";
import type { ProofNet } from "../../../shell/proof/types";
import { POOL, WALLET_CHAIN } from "./pool";

/** The Solana pool covers Solana and Ethereum wallets (no Stellar), on its own cluster. */
export const PROOF_NET: ProofNet = {
  solana: { rpc: POOL.rpcUrl, walletChain: WALLET_CHAIN },
  evmChainId: { eth: mainnet.id, sepolia: sepolia.id },
};

export const PROOF_API_BASE = POOL.apiBase;
