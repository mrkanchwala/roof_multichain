import { Guide } from "../../components/Guide";
import { T } from "../hq";
import { StepOne } from "./StepOne";

/** Screen 3: nothing to do but wait; the new wallet signs by itself. `bridged`: the money comes from another chain.
 *  `sent`: it already left the new wallet. */
export function WorkCard({ step, bridged, sent, problem, onRetry }: { step: string; bridged: boolean; sent: boolean; problem: string | null; onRetry: () => void }) {
  return (
    <div className="step active">
      <StepOne title={problem ? T.work.finish_title : T.work.title} />
      {problem ? (
        <>
          <div className="step-hint">{sent ? T.work.finish_sent : T.work.finish}</div>
          <div className="step-warn-box">{problem}</div>
          <button className="primary-action" onClick={onRetry}>{T.work.retry}</button>
        </>
      ) : (
        <>
          <Guide text={bridged ? T.work.wait_bridge : T.work.wait} />
          <div className="step-hint" role="status">{step === T.work.title ? "" : step}</div>
        </>
      )}
    </div>
  );
}
