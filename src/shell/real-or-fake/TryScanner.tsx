import { ScanBar } from "../components/ScanBar";
import { GAME } from "./config";

/** The live scanner, for the visitor's own transaction (the game itself never scans). */
export function TryScanner() {
  return (
    <section className="rf-part rf-scan">
      <h2>{GAME.copy.scan_title}</h2>
      <ScanBar />
    </section>
  );
}
