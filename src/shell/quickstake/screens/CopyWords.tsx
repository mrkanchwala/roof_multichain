import { COPIED } from "../../../keys/protocol";
import { T } from "../hq";
import { copyUrl } from "../keys";
import type { Kept } from "../keys";
import { KeyFrame } from "./KeyFrame";

/** The Copy buttons: the 12 words and the private key. */
export function CopyWords({ kept, onCopied }: { kept: Kept; onCopied: () => void }) {
  return <KeyFrame src={copyUrl(kept)} title={T.backup.copy} className="quick-copy" hears={COPIED} onHeard={onCopied} />;
}
