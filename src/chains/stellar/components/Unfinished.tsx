import { UnfinishedHome } from "../../../shell/components/UnfinishedHome";
import { useClient } from "../lib/client";
import type { AppClient } from "../lib/client";
import { finishHome, homeArrived } from "../lib/crosschain";
import { toFriendlyError } from "../lib/friendly-error";

export function Unfinished() {
  const client = useClient<AppClient>();
  return (
    <UnfinishedHome pool="stellar" address={client.address} api="" arrived={homeArrived} say={(e) => toFriendlyError(e).message}
      finish={(tx, onStep) => finishHome(client, tx, onStep)} />
  );
}
