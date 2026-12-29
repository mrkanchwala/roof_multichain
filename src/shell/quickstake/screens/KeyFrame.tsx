import { useEffect, useRef } from "react";

/** A piece of the key page (keys.roof.money) in the Stake box: this page can show it, never read it. `hears`: the one
 *  message it sends when its job is done. */
export function KeyFrame({ src, title, className, hears, onHeard }: {
  src: string; title: string; className: string; hears: string; onHeard: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.origin === __KEYS__.url && e.source === frame.current?.contentWindow && e.data === hears) onHeard();
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [hears, onHeard]);
  return <iframe ref={frame} className={className} title={title} src={src} allow="clipboard-write" />;
}
