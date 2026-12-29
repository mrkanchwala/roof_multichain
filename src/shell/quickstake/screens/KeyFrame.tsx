import { useEffect, useRef, useState } from "react";
import type { Tall } from "../../../keys/protocol";

/** However tall the frame says it is, it can't push the page around. */
const MAX_HEIGHT = 260;

/** A piece of the key page (keys.roof.money) in the Stake box: this page can show it, never read it. `hears`: the one
 *  message it sends when its job is done. A frame that says how tall it is gets that height. */
export function KeyFrame({ src, title, className, hears, onHeard }: {
  src: string; title: string; className: string; hears: string; onHeard: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.origin !== __KEYS__.url || e.source !== frame.current?.contentWindow) return;
      if (e.data === hears) return onHeard();
      const tall = (e.data as Partial<Tall> | null)?.height;
      if (typeof tall === "number" && tall > 0) setHeight(Math.min(Math.ceil(tall), MAX_HEIGHT));
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [hears, onHeard]);
  return <iframe ref={frame} className={className} title={title} src={src} style={{ height }} allow="clipboard-write" />;
}
