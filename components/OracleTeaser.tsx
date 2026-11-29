import Link from "next/link";
import { formatDay, type BoardRow, type RuledOut } from "@/lib/oracle";

/**
 * The Oracle's front-page slot: the top of the projected 2027 lineup, how many
 * acts are confirmed, and who is ruled out by touring. Rendered on the server
 * and handed to the (client) planner as a prop.
 */
export function OracleTeaser({ top, ruled }: { top: BoardRow[]; ruled: RuledOut[] }) {
  if (!top.length) return null;
  const locks = top.filter((r) => r.is_confirmed);
  const predicted = top.filter((r) => !r.is_confirmed && !r.is_ruled_out).slice(0, 12);
  const touring = ruled.filter((r) => r.reason === "tour_conflict");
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
        <p className="mt-3">No one is confirmed yet. Here&apos;s who the model likes, in order:</p>
      )}
      <ol className="bill bill-small">
        {predicted.map((r) => (
          <li key={r.artist_slug}>
            <Link href={`/oracle/${r.artist_slug}`}>{r.artist_name}</Link>
          </li>
        ))}
      </ol>
      {touring.length ? (
        <p className="mt-4 text-sm">
          <strong>Ruled out by tour dates:</strong> {touring.map((r) => r.artist_name).join(", ")}.
        </p>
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
