import { T } from "../hq";

/** Screen 3: nothing to do but wait; the new wallet signs by itself. */
export function WorkCard({ step, problem, onRetry }: { step: string; problem: string | null; onRetry: () => void }) {
  return (
    <div className="step active">
      <div className="step-h">{problem ? T.work.finish_title : T.work.title}</div>
      {problem ? (
        <>
          <div className="step-hint">{T.work.finish}</div>
          <div className="step-warn-box">{problem}</div>
          <button className="primary-action" onClick={onRetry}>{T.work.retry}</button>
        </>
      ) : <div className="step-hint" role="status">{step}</div>}
    </div>
  );
}
