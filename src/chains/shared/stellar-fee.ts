import { SITE } from "../../shell/lib/site";

/** The fee cap for a transaction of `operations` operations, as TransactionBuilder wants it: stroops per operation. */
export const stellarFee = (operations = 1): string => String(Math.floor(SITE.stellar.max_fee / operations));
