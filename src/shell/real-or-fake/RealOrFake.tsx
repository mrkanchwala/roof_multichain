// "Real theft or fake?" (B64, founder 23 Dec): five stories, a guess on each, then the truth and the score.
// The game never scans; only the ids of seen cases are kept, in the browser (seen.ts). The cases and SAFU's answers are fixed at build time.
import { useEffect, useRef, useState } from "react";
import { SCAN_HASH } from "../lib/links";
import { CaseCard } from "./CaseCard";
import { GAME } from "./config";
import { newRound, score, withGuess } from "./game";
import type { Round } from "./game";
import { Reveal } from "./Reveal";
import { Score } from "./Score";
import { markSeen, readSeen } from "./seen";
import { TryScanner } from "./TryScanner";
import "./real-or-fake.css";

const { copy, cases, rules } = GAME;
const HAS_PLACEHOLDERS = cases.some((c) => c.placeholder);

function Progress({ at, total }: { at: number; total: number }) {
  return (
    <div className="rf-dots" role="img" aria-label={`Theft ${at + 1} of ${total}`}>
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < at ? "past" : i === at ? "now" : undefined} />)}
      <span>{at + 1} of {total}</span>
    </div>
  );
}

/** One card: the story, and on the right the question, then the answer. */
function Play({ round, onRound, onDone }: { round: Round; onRound: (r: Round) => void; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const story = useRef<HTMLDivElement>(null);
  // A new card takes the focus, so the keyboard and a screen reader start at its story.
  useEffect(() => story.current?.focus(), [at]);

  const theft = round.cards[at];
  useEffect(() => markSeen(theft.id), [theft.id]);
  const guess = round.guesses[at];
  const last = at === round.cards.length - 1;
  return (
    <>
      <Progress at={at} total={round.cards.length} />
      <div className="rf-two">
        <div ref={story} tabIndex={-1}><CaseCard theft={theft} /></div>
        {guess ? (
          <Reveal key={theft.id} theft={theft} guess={guess} last={last} onNext={() => (last ? onDone() : setAt(at + 1))} />
        ) : (
          <div className="rf-ask">
            <p>{copy.ask}</p>
            <div className="rf-choice">
              <button className="secondary-action" onClick={() => onRound(withGuess(round, "real"))}>Real</button>
              <button className="secondary-action" onClick={() => onRound(withGuess(round, "fake"))}>Fake</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function RealOrFake() {
  const [screen, setScreen] = useState<"start" | "play" | "score">("start");
  const [round, setRound] = useState<Round>(() => newRound(cases, rules.cards_per_round, readSeen()));

  const show = (next: typeof screen) => {
    setScreen(next);
    window.scrollTo(0, 0);
  };
  const again = () => {
    setRound(newRound(cases, rules.cards_per_round, readSeen()));
    show("play");
  };

  return (
    <main className="wrap rf">
      {HAS_PLACEHOLDERS ? <p className="rf-placeholder" role="note">{copy.placeholder_note}</p> : null}
      {screen === "start" ? (
        <section className="rf-intro">
          <h1>{copy.title}</h1>
          <p className="rf-lead">{copy.lead}</p>
          <button className="primary-action" onClick={() => show("play")}>{copy.start}</button>
          <p className="rf-small">{copy.start_note}</p>
        </section>
      ) : null}
      {screen === "start" && window.location.hash === SCAN_HASH ? <TryScanner /> : null}
      {screen === "play" ? <Play round={round} onRound={setRound} onDone={() => show("score")} /> : null}
      {screen === "score" ? <Score score={score(round)} total={round.cards.length} onAgain={again} /> : null}
    </main>
  );
}
