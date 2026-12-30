import { IMPORTED } from "../../../keys/protocol";
import { Guide } from "../../components/Guide";
import { CHAIN_NAME } from "../../cover/detectChain";
import { fill, T } from "../hq";
import { checkUrl } from "../keys";
import type { Kept } from "../keys";
import { CopyWords } from "./CopyWords";
import { KeyFrame } from "./KeyFrame";
import { StepOne } from "./StepOne";

const nothing = () => undefined;

/** Before any money moves: the new payout wallet goes into the user's own app, and the end of its address, typed from
 *  there, shows it did. The address itself is never on this screen: then it could be typed from here. */
export function ImportCard({ kept, busy, problem, onImported, onBack }: {
  kept: Kept; busy: boolean; problem: string | null; onImported: () => void; onBack: () => void;
}) {
  return (
    <div className="step active">
      <StepOne title={T.import.title}><button className="step-link" onClick={onBack} disabled={busy}>{T.close}</button></StepOne>
      <Guide text={T.import.guide} />
      <div className="step-hint">{T.import.why}</div>
      <CopyWords kept={kept} onCopied={nothing} />
      <div className="step-hint quick-gap">{fill(T.import.ask, { chain: CHAIN_NAME[kept.kind === "evm" ? "eth" : kept.kind] })}</div>
      <KeyFrame src={checkUrl(kept)} title={T.import.box} className="quick-check" hears={IMPORTED} onHeard={onImported} />
      {problem ? <div className="step-warn-box">{problem}</div> : null}
    </div>
  );
}
