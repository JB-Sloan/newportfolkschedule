import type { Metadata } from "next";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { requireModerator } from "@/lib/supabase/moderator";
import { createClient } from "@/lib/supabase/server";
import {
  ConfirmationForm,
  EvidenceForm,
  RetractEvidence,
  RulingForm,
  WithdrawConfirmation,
  WithdrawRuling,
  type FeatureOption
} from "./OracleTools";
import { COMPUTED_FEATURES, formatDay, REASON_LABEL, type Reason } from "./rules";

/**
 * The Oracle's research tables (E6-12): confirmations (locks from sourced
 * statements), the ruled-out register, and sourced evidence for the researched
 * features. Moderator-only; RLS enforces the same rule on every write (0024,
 * 0026). Read contract: docs/07-oracle-data.md.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Oracle research", robots: { index: false } };

type ArtistRef = { name: string; slug: string } | null;
type ConfirmationRow = {
  id: string;
  artist_id: string;
  detail: string;
  statement_date: string | null;
  source_url: string;
  source_title: string | null;
  checked_on: string;
  withdrawn_at: string | null;
  withdrawn_note: string | null;
  artists: ArtistRef;
};
type RulingRow = {
  id: string;
  artist_id: string;
  edition_id: string | null;
  reason: Reason;
  detail: string;
  conflict_date: string | null;
  conflict_place: string | null;
  source_url: string;
  source_title: string | null;
  checked_on: string;
  withdrawn_at: string | null;
  withdrawn_note: string | null;
  artists: ArtistRef;
};
type EvidenceRow = {
  id: string;
  feature_key: string;
  strength: number;
  explanation: string;
  observed_on: string | null;
  source_url: string;
  source_title: string | null;
  checked_on: string;
  retracted_at: string | null;
  retracted_note: string | null;
  artists: ArtistRef;
};

/** Next Monday 09:07 UTC (pg_cron `oracle-weekly-snapshot`). */
function nextWeeklyRun(now = new Date()): Date {
  const run = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 9, 7));
  run.setUTCDate(run.getUTCDate() + ((8 - run.getUTCDay()) % 7));
  if (run <= now) run.setUTCDate(run.getUTCDate() + 7);
  return run;
}

function weekendLabel(start: string | null, end: string | null): string | null {
  if (!start || !end) return null;
  const s = new Date(`${start}T12:00:00Z`);
  const e = new Date(`${end}T12:00:00Z`);
  const month = (d: Date) => d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const tail = s.getUTCMonth() === e.getUTCMonth() ? `${e.getUTCDate()}` : `${month(e)} ${e.getUTCDate()}`;
  return `${month(s)} ${s.getUTCDate()}–${tail}, ${e.getUTCFullYear()}`;
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function ArtistName({ artist }: { artist: ArtistRef }) {
  if (!artist) return <span className="font-black">Unknown artist</span>;
  return (
    <Link href={`/artist/${artist.slug}`} className="font-black underline">
      {artist.name}
    </Link>
  );
}

function SourceLine({ url, title, checkedOn, observedOn }: { url: string; title: string | null; checkedOn: string; observedOn?: string | null }) {
  return (
    <p className="mt-1 text-xs text-note [overflow-wrap:anywhere]">
      {observedOn ? <>Fact dated {formatDay(observedOn)} · </> : null}
      <a href={url} target="_blank" rel="noreferrer" className="underline">
        {title || host(url)}
      </a>{" "}
      · checked {formatDay(checkedOn)}
    </p>
  );
}

function Gate({ message }: { message: string }) {
  return (
    <PressShell narrow>
      <h1>Oracle research</h1>
      <p className="lede mt-4">{message}</p>
      {message === "Please sign in." ? (
        <Link href="/login?next=/moderate/oracle" className="mt-3 inline-block text-sm font-bold underline">
          Sign in
        </Link>
      ) : null}
    </PressShell>
  );
}

export default async function OracleModeratePage() {
  const supabase = createClient();
  const gate = await requireModerator(supabase);
  if ("error" in gate) return <Gate message={gate.error} />;

  const { data: targetId } = await supabase.rpc("oracle_target_edition");
  const { data: edition } = targetId
    ? await supabase.from("editions").select("id, year, start_date, end_date").eq("id", targetId).maybeSingle()
    : { data: null };
  if (!edition) return <Gate message="The edition being predicted couldn't be loaded. Please try again." />;

  const [confirmationsRes, announcedRes, rulingsRes, evidenceRes, featuresRes, boardRes] = await Promise.all([
    supabase
      .from("oracle_confirmations")
      .select(
        "id, artist_id, detail, statement_date, source_url, source_title, checked_on, withdrawn_at, withdrawn_note, artists(name, slug)"
      )
      .eq("edition_id", edition.id)
      .order("checked_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<ConfirmationRow[]>(),
    supabase.from("lineup_announcements").select("artist_id").eq("edition_id", edition.id),
    supabase
      .from("oracle_ruled_out")
      .select(
        "id, artist_id, edition_id, reason, detail, conflict_date, conflict_place, source_url, source_title, checked_on, withdrawn_at, withdrawn_note, artists(name, slug)"
      )
      .or(`edition_id.is.null,edition_id.eq.${edition.id}`)
      .order("checked_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<RulingRow[]>(),
    supabase
      .from("oracle_evidence")
      .select(
        "id, feature_key, strength, explanation, observed_on, source_url, source_title, checked_on, retracted_at, retracted_note, artists(name, slug)"
      )
      .eq("edition_id", edition.id)
      .order("strength", { ascending: false })
      .order("checked_on", { ascending: false })
      .returns<EvidenceRow[]>(),
    supabase
      .from("prediction_features")
      .select("key, name, weight, description, data_source, is_active")
      .order("key"),
    supabase.from("v_oracle_board").select("as_of").limit(1).maybeSingle()
  ]);
  const loadError =
    confirmationsRes.error ?? announcedRes.error ?? rulingsRes.error ?? evidenceRes.error ?? featuresRes.error;

  const confirmations = confirmationsRes.data ?? [];
  const confirmed = confirmations.filter((c) => !c.withdrawn_at);
  const unconfirmed = confirmations.filter((c) => c.withdrawn_at);
  const announced = new Set((announcedRes.data ?? []).map((a) => a.artist_id));
  // A confirmation outranks a ruling (0026); the stale side gets flagged.
  const lockedIds = new Set([...announced, ...confirmed.map((c) => c.artist_id)]);

  const rulings = rulingsRes.data ?? [];
  const active = rulings
    .filter((r) => !r.withdrawn_at)
    // Tour conflicts are the news; permanent records sit lower.
    .sort((a, b) => Number(b.reason === "tour_conflict") - Number(a.reason === "tour_conflict"));
  const withdrawn = rulings.filter((r) => r.withdrawn_at);
  const ruledIds = new Set(active.map((r) => r.artist_id));

  const features = featuresRes.data ?? [];
  const featureName = new Map(features.map((f) => [f.key, f.name]));
  const options: FeatureOption[] = features
    .filter((f) => f.is_active && !COMPUTED_FEATURES.has(f.key))
    .map((f) => ({ key: f.key, name: f.name, weight: Number(f.weight), description: f.description, dataSource: f.data_source }));

  const evidence = evidenceRes.data ?? [];
  const live = evidence.filter((e) => !e.retracted_at);
  const retracted = evidence.filter((e) => e.retracted_at);
  const byFeature = new Map<string, EvidenceRow[]>();
  for (const e of live) byFeature.set(e.feature_key, [...(byFeature.get(e.feature_key) ?? []), e]);
  const groups = [...byFeature].sort(([a], [b]) => a.localeCompare(b));

  const next = nextWeeklyRun();
  const nextLabel = next.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  const asOf = boardRes.data?.as_of;
  const weekend = weekendLabel(edition.start_date, edition.end_date);
  const year = edition.year;

  return (
    <PressShell narrow>
      <Link href="/moderate" className="back">
        Moderation
      </Link>
      <h1>Oracle research</h1>
      <p className="lede mt-4">
        The three tables that keep The Oracle&apos;s {year} board current: who is confirmed, who can&apos;t play, and
        sourced evidence for the researched features. Every row needs a source link and the date you checked it. Nothing
        is deleted: confirmations and rulings are withdrawn and evidence is retracted, with a note, so post-mortems can
        see them.
      </p>

      <div className="flag mt-5 space-y-1 text-sm">
        <p>
          <strong>Confirmations and rulings show on the board right away.</strong> A confirmed artist shows as a lock and
          a ruled-out one leaves the projected lineup as soon as you save; rank and score catch up at the next weekly run.
        </p>
        <p>
          <strong>Evidence only reaches scores at the Monday run</strong> (next: {nextLabel}, 09:07 UTC).
          {asOf ? ` The board was last scored ${formatDay(asOf)}.` : ""} A snapshot ignores evidence checked after its date.
        </p>
      </div>

      <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
        <a href="#confirmed" className="underline">
          Confirmed ({confirmed.length})
        </a>
        <a href="#ruled-out" className="underline">
          Ruled out ({active.length})
        </a>
        <a href="#evidence" className="underline">
          Evidence ({live.length})
        </a>
      </nav>

      {loadError ? <p className="flag flag-error mt-4">{loadError.message}</p> : null}

      <h2 id="confirmed" className="mt-10 scroll-mt-4">
        Confirmed for {year}
      </h2>
      <p className="mt-2 text-sm text-note">
        &ldquo;Lock&rdquo; means confirmed: announced in a wave, or a sourced public statement that the artist will play.{" "}
        {announced.size} {announced.size === 1 ? "artist is" : "artists are"} locked from{" "}
        <Link href="/moderate/waves" className="underline">
          announcement waves
        </Link>{" "}
        automatically. Add statements here.
      </p>
      <div className="mt-4">
        <ConfirmationForm year={year} />
      </div>
      {confirmed.length === 0 ? (
        <p className="mt-4 bg-white p-4 text-sm text-note">No confirmations from statements yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {confirmed.map((c) => (
            <li key={c.id} className="bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <ArtistName artist={c.artists} />
                  <span className="tag tag-ink">Lock</span>
                  {announced.has(c.artist_id) ? <span className="text-xs text-note">also announced in a wave</span> : null}
                </div>
                <WithdrawConfirmation id={c.id} />
              </div>
              <p className="mt-2 text-sm">{c.detail}</p>
              {ruledIds.has(c.artist_id) ? (
                <p className="flag mt-2 text-sm">Still on the ruled-out register. Withdraw that ruling below.</p>
              ) : null}
              <SourceLine url={c.source_url} title={c.source_title} checkedOn={c.checked_on} observedOn={c.statement_date} />
            </li>
          ))}
        </ul>
      )}
      {unconfirmed.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-bold">Withdrawn ({unconfirmed.length})</summary>
          <ul className="mt-3 space-y-2">
            {unconfirmed.map((c) => (
              <li key={c.id} className="bg-white p-3 text-sm">
                <ArtistName artist={c.artists} />
                <p className="mt-1 text-note line-through">{c.detail}</p>
                <p className="mt-1">
                  Withdrawn {formatDay(c.withdrawn_at)}: {c.withdrawn_note}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <h2 id="ruled-out" className="mt-12 scroll-mt-4">
        Ruled out for {year}
      </h2>
      <p className="mt-2 text-sm text-note">
        Active rulings for {year} plus permanent ones (deceased, disbanded, retired). They feed F03 and hide the artist from
        the board.
      </p>
      <div className="mt-4">
        <RulingForm year={year} weekend={weekend} />
      </div>
      {active.length === 0 ? (
        <p className="mt-4 bg-white p-4 text-sm text-note">No active rulings.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {active.map((r) => (
            <li key={r.id} className="bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <ArtistName artist={r.artists} />
                  <span className={r.reason === "tour_conflict" ? "tag tag-ink" : "tag"}>{REASON_LABEL[r.reason]}</span>
                  <span className="text-xs text-note">{r.edition_id ? `${year} only` : "Permanent"}</span>
                </div>
                <WithdrawRuling id={r.id} />
              </div>
              <p className="mt-2 text-sm">{r.detail}</p>
              {lockedIds.has(r.artist_id) ? (
                <p className="flag mt-2 text-sm">
                  {r.artists?.name ?? "This artist"} is confirmed for {year}, which outranks this ruling. Withdraw it.
                </p>
              ) : null}
              {r.conflict_date ? (
                <p className="mt-1 text-sm font-bold">
                  {formatDay(r.conflict_date)}
                  {r.conflict_place ? ` · ${r.conflict_place}` : ""}
                </p>
              ) : null}
              <SourceLine url={r.source_url} title={r.source_title} checkedOn={r.checked_on} />
            </li>
          ))}
        </ul>
      )}
      {withdrawn.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-bold">Withdrawn ({withdrawn.length})</summary>
          <ul className="mt-3 space-y-2">
            {withdrawn.map((r) => (
              <li key={r.id} className="bg-white p-3 text-sm">
                <ArtistName artist={r.artists} /> <span className="text-note">· {REASON_LABEL[r.reason]}</span>
                <p className="mt-1 text-note line-through">{r.detail}</p>
                <p className="mt-1">
                  Withdrawn {formatDay(r.withdrawn_at)}: {r.withdrawn_note}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <h2 id="evidence" className="mt-12 scroll-mt-4">
        Evidence
      </h2>
      <p className="mt-2 text-sm text-note">
        Sourced values for the researched features. F01, F03, F06, F20 and F21 are computed from the archive and don&apos;t
        take evidence.
      </p>
      <div className="mt-4">
        <EvidenceForm features={options} year={year} />
      </div>
      {groups.length === 0 ? (
        <p className="mt-4 bg-white p-4 text-sm text-note">No evidence logged for {year} yet.</p>
      ) : (
        groups.map(([key, rows]) => (
          <section key={key} className="mt-6" aria-label={featureName.get(key) ?? key}>
            <h3 className="text-lg font-black">
              {key.slice(0, 3)} {featureName.get(key) ?? key}{" "}
              <span className="text-sm font-normal text-note">
                · {rows.length} {rows.length === 1 ? "row" : "rows"}
              </span>
            </h3>
            <ul className="mt-2 space-y-2">
              {rows.map((e) => (
                <li key={e.id} className="bg-white p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <ArtistName artist={e.artists} />
                      <span className="tag" title="Strength (0–1)">
                        {Number(e.strength).toFixed(2).replace(/\.?0+$/, "")}
                      </span>
                    </div>
                    <RetractEvidence id={e.id} />
                  </div>
                  <p className="mt-2 text-sm">{e.explanation}</p>
                  <SourceLine url={e.source_url} title={e.source_title} checkedOn={e.checked_on} observedOn={e.observed_on} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {retracted.length ? (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-bold">Retracted ({retracted.length})</summary>
          <ul className="mt-3 space-y-2">
            {retracted.map((e) => (
              <li key={e.id} className="bg-white p-3 text-sm">
                <ArtistName artist={e.artists} />{" "}
                <span className="text-note">· {featureName.get(e.feature_key) ?? e.feature_key}</span>
                <p className="mt-1 text-note line-through">{e.explanation}</p>
                <p className="mt-1">
                  Retracted {formatDay(e.retracted_at)}: {e.retracted_note}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </PressShell>
  );
}
