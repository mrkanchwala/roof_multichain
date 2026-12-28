import { useEffect, useRef } from "react";
import { COPIED } from "../../../keys/protocol";
import { T } from "../hq";
import { copyUrl } from "../keys";
import type { Kept } from "../keys";

/** The Copy button. It is the key page's own (keys.roof.money) in a frame: this page can show it, never read it. */
export function CopyWords({ kept, onCopied }: { kept: Kept; onCopied: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.origin === __KEYS__.url && e.source === frame.current?.contentWindow && e.data === COPIED) onCopied();
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [onCopied]);
  return <iframe ref={frame} className="quick-copy" title={T.backup.copy} src={copyUrl(kept)} allow="clipboard-write" />;
}
