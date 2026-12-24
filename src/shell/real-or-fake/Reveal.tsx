import { useEffect, useRef } from "react";
import { GAME } from "./config";
import type { TheftCase, Truth } from "./config";

const WORD: Record<Truth, string> = { real: "Real", fake: "Fake" };
const EXT = { target: "_blank", rel: "noopener noreferrer nofollow" } as const;

/** The answer to one card. Takes the focus, so a screen reader reads it and the keyboard goes on from here. */
export function Reveal({ theft, guess, last, onNext }: { theft: TheftCase; guess: Truth; last: boolean; onNext: () => void }) {
  const { copy } = GAME;
  const truth = useRef<HTMLParagraphElement>(null);
  useEffect(() => truth.current?.focus(), []);

  return (
    <div className="rf-reveal">
      <p className={`rf-truth ${theft.truth}`} ref={truth} tabIndex={-1}>
        {theft.truth === "real" ? copy.truth_real : copy.truth_fake}
      </p>
      <dl>
        <div>
          <dt>You said</dt>
          <dd>{WORD[guess]}</dd>
        </div>
        <div>
          <dt>ROOF said</dt>
          <dd>{theft.safu ? WORD[theft.safu] : copy.verdict_pending}</dd>
        </div>
      </dl>
      <p className="rf-why">{theft.reason}</p>
      {theft.tx_url || theft.report ? (
        <p className="rf-proof">
          {theft.tx_url ? <a href={theft.tx_url} {...EXT}>{copy.tx_link}</a> : null}
          {theft.report ? <a href={theft.report.url} {...EXT}>{theft.report.label}</a> : null}
        </p>
      ) : null}
      <button className="primary-action" onClick={onNext}>{last ? "See my score" : "Next"}</button>
    </div>
  );
}
