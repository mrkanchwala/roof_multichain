import { T } from "../hq";
import { StepOne } from "./StepOne";

/** Screen 3: nothing to do but wait; the new wallet signs by itself. */
export function WorkCard({ step, problem, onRetry }: { step: string; problem: string | null; onRetry: () => void }) {
  return (
    <div className="step active">
      <StepOne title={problem ? T.work.finish_title : T.work.title} />
      {problem ? (
        <>
          <div className="step-hint">{T.work.finish}</div>
          <div className="step-warn-box">{problem}</div>
          <button className="primary-action" onClick={onRetry}>{T.work.retry}</button>
        </>
      ) : <div className="step-hint" role="status">{step === T.work.title ? "" : step}</div>}
    </div>
  );
}
