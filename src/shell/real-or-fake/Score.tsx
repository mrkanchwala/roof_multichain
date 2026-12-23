import { useEffect, useRef, useState } from "react";
import { HOME_PATH, LIQUIDITY_HREF, PAGE_PATH } from "../lib/links";
import { SITE } from "../lib/site";
import { GAME } from "./config";
import { TryScanner } from "./TryScanner";

const COPIED_MS = 2000;

function ShareButton({ score, total }: { score: number; total: number }) {
  const { copy } = GAME;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(t);
  }, [copied]);

  const share = async () => {
    const text = copy.share_text.replace("{score}", String(score)).replace("{total}", String(total));
    const url = SITE.site.url + PAGE_PATH.real_or_fake;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
      }
    } catch {
      // The visitor closed the share sheet, or the browser blocked it: nothing was shared.
    }
  };
  return <button className="secondary-action" onClick={share} aria-live="polite">{copied ? copy.share_done : copy.share}</button>;
}

/** After the last card: the visitor's score, what else stands between a fake and a payout, where to go next. */
export function Score({ score, total, onAgain }: { score: number; total: number; onAgain: () => void }) {
  const { copy, steps } = GAME;
  const result = useRef<HTMLHeadingElement>(null);
  useEffect(() => result.current?.focus(), []);

  return (
    <>
      <section className="rf-part">
        <h1 className="rf-score" ref={result} tabIndex={-1}>
          <span>You got</span> <strong>{score}<small>/{total}</small></strong>
        </h1>
        <p className="rf-lead">{score === total ? copy.score_line_perfect : copy.score_line}</p>
        <div className="rf-row">
          <button className="primary-action" onClick={onAgain}>{copy.again}</button>
          <ShareButton score={score} total={total} />
        </div>
        <p className="rf-small">{copy.score_note}</p>
      </section>

      <TryScanner />

      <section className="rf-part">
        <h2>{copy.rules_title}</h2>
        <ol className="rf-steps">
          {steps.map((s) => (
            <li key={s.name}>
              <b>{s.name}</b>
              <span>{s.text}</span>
            </li>
          ))}
        </ol>
        <p className="rf-fake-cost">{copy.fake_cost}</p>
      </section>

      <section className="rf-part">
        <h2>{SITE.hero.headline} {SITE.hero.accent}</h2>
        <p className="rf-lead">{copy.next_lead}</p>
        <div className="rf-row">
          <a className="primary-action" href={LIQUIDITY_HREF}>{copy.next_pool}</a>
          <a className="secondary-action" href={HOME_PATH}>{copy.next_stake}</a>
        </div>
      </section>
    </>
  );
}
