import { fill, T } from "../hq";
import type { QuickPool } from "../pool";
import { StepOne } from "./StepOne";

/** Until the key page has said whether a wallet is kept here: the box says what it waits for, never goes empty. */
export function OpenCard({ pool, problem, onRetry }: { pool: QuickPool; problem: string | null; onRetry: () => void }) {
  return (
    <div className="step active">
      <StepOne title={fill(T.start.title, { pool: pool.chain })} />
      {problem ? (
        <>
          <div className="step-warn-box" role="alert">{problem}</div>
          <button className="primary-action" onClick={onRetry}>{T.work.retry}</button>
        </>
      ) : <div className="step-hint" role="status">{T.work.opening}</div>}
    </div>
  );
}
