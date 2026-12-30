import { UnfinishedHome } from "../../../shell/components/UnfinishedHome";
import { useClient } from "../lib/client";
import { finishHome, homeAbout, homeArrived } from "../lib/cctp/home";
import { homeSender } from "../lib/cctp/act";
import { POOL } from "../lib/pool";
import { toFriendlyError } from "../lib/friendly-error";

export function Unfinished() {
  const client = useClient();
  return (
    <UnfinishedHome pool="solana" address={client.address} api={POOL.apiBase} arrived={homeArrived} say={(e) => toFriendlyError(e).message}
      finish={(tx, onStep) => finishHome(homeSender(client), tx, onStep)} detail={(tx) => homeAbout(homeSender(client), tx)} />
  );
}
