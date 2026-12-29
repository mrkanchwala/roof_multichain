// The ONE place a Stellar transaction gets signed: by the staking wallet the /stake page opened (B66) when it is
// that address, else by the user's wallet app through the kit. Apart from stellar-wallet.ts so code that only
// signs never loads the wallet list.
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";
import { localWalletFor } from "./local-wallet";
import { otherAccount } from "./other-account";

export async function signStellar(xdr: string, networkPassphrase: string, address: string): Promise<string> {
  const local = localWalletFor(address);
  if (local) return local.stellarSign(xdr, networkPassphrase);
  const { signedTxXdr, signerAddress } = await StellarWalletsKit.signTransaction(xdr, { networkPassphrase, address });
  if (signerAddress && signerAddress !== address) throw otherAccount(address); // the network would refuse it, without saying why
  return signedTxXdr;
}
