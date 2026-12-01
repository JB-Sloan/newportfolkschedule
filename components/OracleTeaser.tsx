import Link from "next/link";
import { formatDay, type BoardRow, type OracleMeta, type RuledOut } from "@/lib/oracle";

/**
 * The Oracle's front-page slot: the top of the projected 2027 lineup, how many
 * acts are confirmed, and who is ruled out by touring. Rendered on the server
 * and handed to the (client) planner as a prop.
 */
export function OracleTeaser({
  top,
  watch,
  ruled,
  meta
}: {
  top: BoardRow[];
  watch: BoardRow[];
  ruled: RuledOut[];
  meta: OracleMeta | null;
}) {
  if (!top.length) return null;
  const locks = top.filter((r) => r.is_confirmed);
  // First-timers get their own line below, so the list here is the returning favorites.
  const predicted = top.filter((r) => !r.is_confirmed && !r.is_ruled_out && !r.is_newcomer).slice(0, 12);
  const share = meta ? Math.round(meta.newcomer_share * 100) : null;
  // Show first-timers in rank order up to the first big tie, then count the tie
  // instead of implying an order among artists with identical evidence.
  const tieAt = watch.findIndex((r) => watch.filter((x) => x.pool_rank === r.pool_rank).length > 3);
  const leaders = (tieAt === -1 ? watch : watch.slice(0, tieAt)).slice(0, 10);
  // If the tie starts at the top, still name a few rather than an empty list.
  const allTied = leaders.length === 0;
  const shown = allTied ? watch.slice(0, 8) : leaders;
  const tieRank = tieAt === -1 ? null : watch[tieAt].pool_rank;
  const tied = tieRank === null ? 0 : watch.filter((x) => x.pool_rank === tieRank && !shown.includes(x)).length;
  const others = watch.length - shown.length - tied;
  const groups = new Map<string, string[]>();
  for (const r of ruled) {
    const label = r.reason === "tour_conflict" ? "Touring elsewhere that weekend" : r.reason_label;
    groups.set(label, [...(groups.get(label) ?? []), r.artist_name]);
  }
  return (
    <section className="teaser" data-decade="2020" aria-labelledby="oracle-teaser">
      <p className="liner text-sm">The Oracle · Newport Folk 2027</p>
      <h2 id="oracle-teaser" className="mt-1">
        Who plays 2027?
      </h2>
      {locks.length ? (
        <p className="mt-3">
          <strong>Confirmed:</strong>{" "}
          {locks.map((r, i) => (
            <span key={r.artist_slug}>
              {i ? ", " : ""}
              <Link href={`/oracle/${r.artist_slug}`} className="underline">
                {r.artist_name}
              </Link>
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-3">No one is confirmed yet. The returning artists the model likes most, in order:</p>
      )}
      <ol className="bill bill-small">
        {predicted.map((r) => (
          <li key={r.artist_slug}>
            <Link href={`/oracle/${r.artist_slug}`}>{r.artist_name}</Link>
          </li>
        ))}
      </ol>
      {meta && share !== null && watch.length ? (
        <div className="mt-5">
          <h3 className="text-lg">First-timers</h3>
          <p className="mt-1 text-sm">
            About {share}% of Newport&apos;s lineup is usually first-timers, so the Oracle holds {meta.newcomer_slots} of its{" "}
            {meta.likely_slots} projected slots for them.{" "}
            {meta.newcomers_likely
              ? `${meta.newcomers_likely} already rate as likely.`
              : "None has strong enough evidence to rate as likely yet."}{" "}
            The {watch.length} we&apos;re watching{allTied ? "" : ", in order"}:
          </p>
          <ul className="bill bill-small">
            {shown.map((r) => (
              <li key={r.artist_slug}>
                <Link href={`/oracle/${r.artist_slug}`}>{r.artist_name}</Link>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm">
            {tied > 0 ? `Plus ${tied} more tied on the same evidence${others > 0 ? `, and ${others} ranked below them` : ""}. ` : others > 0 ? `Plus ${others} more. ` : ""}
            <Link href="/oracle#watch" className="underline">
              All {watch.length} first-timers to watch
            </Link>
          </p>
        </div>
      ) : null}
      {groups.size ? (
        <div className="mt-5">
          <h3 className="text-lg">Ruled out</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {[...groups].map(([label, names]) => (
              <li key={label}>
                <strong>{label}:</strong> {names.join(", ")}.
              </li>
            ))}
          </ul>
          <Link href="/oracle#ruled" className="mt-1 inline-block text-sm underline">
            Reasons and sources
          </Link>
        </div>
      ) : null}
      <p className="liner mt-2 text-sm">
        Ranks, not odds, and every point is explained. Updated {formatDay(top[0].as_of)}.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/oracle" className="btn">
          See the full board
        </Link>
        <Link href="/news" className="btn btn-quiet">
          Latest news
        </Link>
      </div>
    </section>
  );
}
