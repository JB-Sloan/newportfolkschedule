import type { Metadata } from "next";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { pageMeta } from "@/lib/archive-meta";
import { OracleWhy } from "@/components/OracleWhy";
import {
  createPublicClient,
  formatDay,
  getBoard,
  getConfirmed,
  getFeatures,
  getFestivals,
  getMeta,
  getRuledOut,
  type BoardRow,
  type Festival,
  type OracleMeta
} from "@/lib/oracle";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({
  title: "The Oracle: who plays Newport Folk 2027?",
  description:
    "A transparent, sourced model ranking who is likely to play Newport Folk 2027, which first-timers to watch, who is confirmed, and who has been ruled out.",
  path: "/oracle"
});

function Ranked({ rows, why }: { rows: BoardRow[]; why: boolean }) {
  return (
    <ol className="oracle-list">
      {rows.map((r) => (
        <li key={r.artist_slug}>
          <span className="rk">{r.rank}</span>
          <div>
            <Link href={`/oracle/${r.artist_slug}`} className="nm">
              {r.artist_name}
            </Link>
            {r.is_ruled_out ? <span className="tag ml-2">{r.ruled_out_label ?? "Ruled out"}</span> : null}
            {r.summary ? <p className="liner mt-1 text-sm">{r.summary}</p> : null}
            {why && r.breakdown ? (
              <details>
                <summary>Why {r.score.toFixed(1)}?</summary>
                <OracleWhy breakdown={r.breakdown} score={r.score} />
              </details>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default async function OraclePage() {
  const supabase = createPublicClient();
  let error: string | null = null;
  let top: BoardRow[] = [];
  let rest: BoardRow[] = [];
  let ruled: Awaited<ReturnType<typeof getRuledOut>> = [];
  let confirmed: Awaited<ReturnType<typeof getConfirmed>> = [];
  let features: Awaited<ReturnType<typeof getFeatures>> = [];
  let meta: OracleMeta | null = null;
  let festivals: Festival[] = [];
  try {
    [top, rest, ruled, confirmed, features, meta, festivals] = await Promise.all([
      getBoard(supabase, { tiers: ["lock", "likely"], withBreakdown: true }),
      getBoard(supabase, { tiers: ["longshot", "dark_horse"], withBreakdown: true }),
      getRuledOut(supabase),
      getConfirmed(supabase),
      getFeatures(supabase),
      getMeta(supabase),
      getFestivals(supabase)
    ]);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const likelyReturning = top.filter((r) => r.tier === "likely" && !r.is_newcomer);
  const likelyNew = top.filter((r) => r.tier === "likely" && r.is_newcomer);
  const watchNew = rest
    .filter((r) => r.is_newcomer)
    .sort((a, b) => (a.pool_rank ?? 9999) - (b.pool_rank ?? 9999));
  const longshots = rest.filter((r) => r.tier === "longshot" && !r.is_newcomer);
  const darkHorses = rest.filter((r) => r.tier === "dark_horse" && !r.is_newcomer);
  const newSlots = meta?.newcomer_slots ?? 36;
  const retSlots = meta?.returning_slots ?? 24;
  const sharePct = meta ? Math.round(meta.newcomer_share * 100) : 60;
  const asOf = top[0]?.as_of ?? rest[0]?.as_of;
  const live = features.filter((f) => f.is_live);
  const unlit = features.filter((f) => !f.is_live);
  const tourConflicts = ruled.filter((r) => r.reason === "tour_conflict");
  const otherRulings = ruled.filter((r) => r.reason !== "tour_conflict");

  return (
    <PressShell current="/oracle" decade={2020}>
      <div style={{ maxWidth: "52rem" }}>
        <h1>Who plays Newport 2027?</h1>
        <p className="lede mt-5">
          The Oracle ranks every artist with a reason to be on the 2027 bill, from Newport history, new records,
          nearby festivals and fan demand, and it saves most of the bill for first-timers, because that&apos;s what
          Newport does. Every point has a reason you can check. These are ranks, not odds.
        </p>
        <p className="liner mt-3 text-sm">
          {asOf ? <>Updated {formatDay(asOf)} · </> : null}
          {live.length} of {features.length} signals live ·{" "}
          <a href="#how" className="underline">
            How it works
          </a>{" "}
          ·{" "}
          <Link href="/news" className="underline">
            Latest news
          </Link>
        </p>

        {error ? <p className="flag flag-error mt-6">{error}</p> : null}

        <section className="mt-12" aria-labelledby="locks">
          <h2 id="locks">Locks</h2>
          {confirmed.length ? (
            <ul className="oracle-list">
              {confirmed.map((c) => (
                <li key={c.artist_slug}>
                  <span className="rk" aria-hidden="true">
                    ✓
                  </span>
                  <div>
                    <Link href={`/oracle/${c.artist_slug}`} className="nm">
                      {c.artist_name}
                    </Link>
                    <p className="liner mt-1 text-sm">
                      {c.detail}
                      {c.source_url ? (
                        <>
                          {" "}
                          <a href={c.source_url} className="underline" rel="noopener noreferrer" target="_blank">
                            source
                          </a>
                        </>
                      ) : null}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flag mt-4">
              No locks yet. An artist becomes a lock only when Newport announces them, or when they say publicly that
              they&apos;ll be there. Everything below is a prediction.
            </p>
          )}
        </section>

        <section className="mt-14" aria-labelledby="likely">
          <h2 id="likely">The projected lineup</h2>
          <p className="mt-2 text-sm note">
            A typical Newport bill is about 60 acts, and {sharePct}% of them are first-timers. So the projection
            holds {retSlots} slots for returning artists and {newSlots} for newcomers, less anyone already
            confirmed. Open any name to see its score line by line.
          </p>

          <h3 className="mt-8 text-xl">Returning ({likelyReturning.length} of {retSlots} slots)</h3>
          <Ranked rows={likelyReturning} why />

          <h3 className="mt-10 text-xl" id="first-timers">
            First-timers ({likelyNew.length} of {newSlots} slots)
          </h3>
          {likelyNew.length ? (
            <Ranked rows={likelyNew} why />
          ) : (
            <p className="flag mt-3">
              None yet. A first-timer is projected only with real 2027 evidence: tour dates that put them near
              Newport with a festival day free, a nod from Newport&apos;s own programmers, or two signals including a
              new record or a related-festival booking. Most of these slots fill from news that hasn&apos;t broken
              yet. Here&apos;s who we&apos;re watching.
            </p>
          )}
        </section>

        <section className="mt-14" aria-labelledby="watch">
          <h2 id="watch">First-timers to watch</h2>
          <p className="mt-2 text-sm note">
            Never played Newport, with at least one 2027 signal. The daily news scan adds more as tours and
            lineups are announced.
          </p>
          <Ranked rows={watchNew} why />
        </section>

        <section className="mt-14" aria-labelledby="longshots">
          <h2 id="longshots">Longshots</h2>
          <p className="mt-2 text-sm note">Returning artists just outside the projection. Plausible, with less behind them.</p>
          <Ranked rows={longshots} why={false} />
        </section>

        <section className="mt-14" aria-labelledby="dark">
          <h2 id="dark">Dark horses</h2>
          <p className="mt-2 text-sm note">A reason or two, no more.</p>
          <ul className="cols">
            {darkHorses.map((r) => (
              <li key={r.artist_slug}>
                <span className="liner text-sm">{r.rank}</span>{" "}
                <Link href={`/oracle/${r.artist_slug}`} className="underline">
                  {r.artist_name}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14" aria-labelledby="ruled">
          <h2 id="ruled">Ruled out</h2>
          <p className="mt-2 text-sm note">
            Checked by a moderator, with a source. An artist is ruled out for touring only when the booking makes the
            whole weekend impractical.
          </p>
          <ul className="oracle-list">
            {[...tourConflicts, ...otherRulings].map((r) => (
              <li key={r.id}>
                <span className="rk" aria-hidden="true">
                  ✕
                </span>
                <div>
                  <Link href={`/oracle/${r.artist_slug}`} className="nm">
                    {r.artist_name}
                  </Link>{" "}
                  <span className="tag">{r.reason_label}</span>
                  <p className="mt-1">{r.detail}</p>
                  <p className="liner text-sm">
                    <a href={r.source_url} className="underline" rel="noopener noreferrer" target="_blank">
                      {r.source_title ?? "Source"}
                    </a>{" "}
                    · checked {formatDay(r.checked_on)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="notes mt-16" aria-labelledby="how" id="how">
          <h2>How it works</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5">
            <li>
              Each signal adds or subtracts points: its weight times a 0–1 strength. An artist&apos;s score is the sum,
              and the board ranks by score.
            </li>
            <li>
              <strong>Lock</strong> means confirmed: announced by Newport, or a public statement that they&apos;ll
              play. The model never makes a lock on its own.
            </li>
            <li>
              Newport history fades once an artist has been away more than five years. In the archive, returns are
              steady for gaps of one to five editions, then fall away.
            </li>
            <li>
              Most of every Newport bill is first-timers: {sharePct}% over the last ten festivals. The projection
              keeps that share for newcomers, and favors the ones whose tours bring them near Newport with a
              festival day free.
            </li>
            <li>
              Bands get half credit for Newport sets their current members played on their own.
            </li>
            <li>
              Playing the year before counts against an artist. Regulars billed one year came back the next only 5.5% of
              the time, against 9–11% after a two-to-five-year gap.
            </li>
            <li>
              Researched signals (new albums, festival bookings, tour dates) appear only where someone found a source. A
              missing signal means &ldquo;not researched yet&rdquo;, not &ldquo;no&rdquo;.
            </li>
            <li>There are no percentages until the model has two festivals of results to check itself against.</li>
          </ul>

          {festivals.length ? (
            <>
              <h3 className="mt-8">Which festivals predict Newport</h3>
              <p className="mt-2 text-sm">
                We matched past lineups against Newport&apos;s. Among acts that have played Newport, this is how much
                more often they played it in a summer they also played the festival. Every festival we&apos;ve
                measured points the same way, and the closer to Newport weekend, the stronger: FloydFest is often
                the same weekend, and acts route through both. A festival booking&apos;s weight on the board comes
                from these numbers.
              </p>
              <ul className="credits mt-3">
                {festivals.map((f) => (
                  <li key={f.festival}>
                    <span className="liner">×{f.lift_same.toFixed(1)}</span>
                    <span>
                      <strong>{f.name}</strong>
                      <span className="liner text-sm">
                        {" "}
                        · {f.timing} · {f.sample_n} acts, {f.years}
                        {f.lift_next ? ` · next summer ×${f.lift_next.toFixed(1)}` : ""}
                      </span>
                      {f.examples ? <span className="block text-sm note">Both: {f.examples}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <h3 className="mt-8">Signals and weights</h3>
          <ul className="credits mt-3">
            {live.map((f) => (
              <li key={f.feature_key}>
                <span className="liner">
                  {f.signed_weight > 0 ? "+" : ""}
                  {f.signed_weight}
                </span>
                <span>
                  <strong>{f.name}</strong>
                  <span className="liner text-sm">
                    {" "}
                    · {f.artists_with_signal} artist{f.artists_with_signal === 1 ? "" : "s"} · {f.data_source}
                  </span>
                  {f.description ? <span className="block text-sm note">{f.description}</span> : null}
                </span>
              </li>
            ))}
          </ul>
          {unlit.length ? (
            <p className="mt-6 text-sm">
              <strong>Not yet calculated:</strong>{" "}
              {unlit.map((f) => `${f.name} (${f.signed_weight > 0 ? "+" : ""}${f.signed_weight})`).join(" · ")}
            </p>
          ) : null}
        </section>
      </div>
    </PressShell>
  );
}
