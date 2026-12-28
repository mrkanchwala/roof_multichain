import { UnfinishedHome } from "../../../shell/components/UnfinishedHome";
import { useClient } from "../lib/client";
import { finishHome } from "../lib/cctp/home";
import { homeSender } from "../lib/cctp/act";
import { toFriendlyError } from "../lib/friendly-error";

export function Unfinished() {
  const client = useClient();
  return (
    <UnfinishedHome pool="solana" address={client.address} say={(e) => toFriendlyError(e).message}
      finish={(tx, onStep) => finishHome(homeSender(client), tx, onStep)} />
  );
}
