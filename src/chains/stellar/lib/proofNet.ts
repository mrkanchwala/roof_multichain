import { mainnet, sepolia } from "viem/chains";
import type { ProofNet } from "../../../shell/proof/types";
import { HORIZON_URL, NETWORK_PASSPHRASE, SOLANA_RPC_URL } from "./network";
import { POOL } from "./pool";

/** Where the multichain pool's covered wallets send their proof (config/pool.<network>.json). */
export const PROOF_NET: ProofNet = {
  solana: { rpc: SOLANA_RPC_URL, walletChain: POOL.solana.wallet_chain },
  evmChainId: { eth: mainnet.id, sepolia: sepolia.id },
  stellar: { horizon: HORIZON_URL, passphrase: NETWORK_PASSPHRASE },
};

/** This pool's claim API is the site's own origin. */
export const PROOF_API_BASE = "";
