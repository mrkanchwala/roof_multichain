import type { TheftCase } from "./config";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** One person's story, the same before and after the guess. */
export function CaseCard({ theft }: { theft: TheftCase }) {
  return (
    <article className="rf-story">
      <h2>“{theft.title}”</h2>
      <dl>
        <div>
          <dt>Staked</dt>
          <dd>{usd(theft.staked_usd)}, {theft.staked_ago}</dd>
        </div>
        <div>
          <dt>Lost</dt>
          <dd>{usd(theft.lost_usd)} in {theft.lost_asset}</dd>
        </div>
      </dl>
      <p className="rf-quote">They say: “{theft.quote}”</p>
    </article>
  );
}
