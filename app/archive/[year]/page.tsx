import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EditionSleeve } from "@/components/EditionSleeve";
import { decadeOf, PressShell } from "@/components/PressShell";
import { getEditionMeta, nameList, pageMeta } from "@/lib/archive-meta";
import { createClient } from "@/lib/supabase/server";

/** A single edition's lineup. Years with stages/times (2026+) render as a
 *  schedule timeline like the planner; historical years fall back to a flat
 *  list of billings. */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { year: string } }): Promise<Metadata> {
  const e = await getEditionMeta(Number(params.year));
  if (!e) return { title: "Edition not found", robots: { index: false } };
  const path = `/archive/${e.year}`;
  if (e.isUpcoming) {
    return pageMeta({
      title: `Newport Folk Festival ${e.year}: lineup TBA`,
      description: `The Newport Folk Festival ${e.year} lineup hasn't been announced yet. Follow The Oracle's fan-made predictions and every past lineup since 1959.`,
      path,
      ownImage: true
    });
  }
  const who = e.names.length ? ` including ${nameList(e.names, 4)}` : "";
  return pageMeta({
    title: e.isCancelled ? `Newport Folk Festival ${e.year} (cancelled)` : `Newport Folk Festival ${e.year} lineup`,
    description: e.isCancelled
      ? `Newport Folk Festival ${e.year} was cancelled.${e.setCount ? ` ${e.setCount} acts had been billed${who}.` : ""}`
      : `Who played Newport Folk Festival ${e.year}: ${e.setCount} ${e.setCount === 1 ? "act" : "acts"}${who}. Sit-ins, guests and setlists from the fan-kept archive.`,
    path,
    ownImage: true
  });
}

const TIME = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York"
});
const DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "America/New_York"
});

type SetRow = {
  slug: string;
  billed_name: string;
  set_kind: string;
  is_surprise: boolean;
  scheduled_start: string | null;
  scheduled_end: string | null;
  billed_artist_id: string | null;
  stages: { name: string; sort_order: number } | null;
  events: { kind: string; date: string } | null;
  setlist_entries: { count: number }[];
};

const songCount = (s: SetRow) => s.setlist_entries?.[0]?.count ?? 0;

const songs = (n: number) => (n ? `${n} ${n === 1 ? "song" : "songs"}` : "");

// Minute-of-day in festival time (America/New_York), matching the planner grid.
function minuteOfDay(iso: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone: "America/New_York"
  }).formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

function railLabel(min: number) {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  const h12 = h24 % 12 || 12;
  return `${h12}:${m.toString().padStart(2, "0")} ${h24 >= 12 ? "PM" : "AM"}`;
}

const PX_PER_MIN = 2.2;
const SLOT = 30;
const RAIL = 84;
const COL_MIN = 150;

function DayTimeline({ year, date, sets }: { year: number; date: string; sets: SetRow[] }) {
  const stages = [...new Map(sets.map((s) => [s.stages!.name, s.stages!.sort_order])).entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);

  const starts = sets.map((s) => minuteOfDay(s.scheduled_start!));
  const ends = sets.map((s) =>
    s.scheduled_end ? minuteOfDay(s.scheduled_end) : minuteOfDay(s.scheduled_start!) + 60
  );
  const startMin = Math.floor(Math.min(...starts) / SLOT) * SLOT;
  const endMin = Math.ceil(Math.max(...ends) / SLOT) * SLOT;
  const height = Math.max(240, (endMin - startMin) * PX_PER_MIN);

  const ticks: number[] = [];
  for (let m = startMin; m <= endMin; m += 60) ticks.push(m);

  const gridCols = `${RAIL}px repeat(${stages.length}, minmax(${COL_MIN}px, 1fr))`;
  const minWidth = RAIL + stages.length * COL_MIN;

  return (
    <section className="mt-12">
      <h2>{DAY.format(new Date(`${date}T12:00:00-04:00`))}</h2>
      <p className="liner note mt-2 text-sm">
        {stages.length} {stages.length === 1 ? "stage" : "stages"}, {sets.length} sets
      </p>
      <div className="mt-4 overflow-x-auto overflow-y-hidden pb-3" tabIndex={0} role="region" aria-label="Schedule">
        <div style={{ minWidth }}>
          <div className="grid" style={{ gridTemplateColumns: gridCols }}>
            <div />
            {stages.map((name) => (
              <div key={name} className="mx-[3px] bg-ink px-2 py-2 text-sm font-bold leading-tight text-white">
                {name}
              </div>
            ))}
          </div>
          <div className="grid" style={{ gridTemplateColumns: gridCols, height }}>
            <div className="relative" style={{ height }}>
              {ticks.map((t) => (
                <span
                  key={t}
                  className="liner absolute right-2 text-xs tabular-nums"
                  style={{ top: (t - startMin) * PX_PER_MIN, transform: t === startMin ? undefined : "translateY(-50%)" }}
                >
                  {railLabel(t)}
                </span>
              ))}
            </div>
            {stages.map((name) => (
              <div key={name} className="relative mx-[3px] bg-paper" style={{ height }}>
                {sets
                  .filter((s) => s.stages!.name === name)
                  .map((s) => {
                    const start = minuteOfDay(s.scheduled_start!);
                    const end = s.scheduled_end ? minuteOfDay(s.scheduled_end) : start + 60;
                    const dur = Math.max(20, end - start);
                    const extra = [s.set_kind !== "standard" ? s.set_kind : "", songs(songCount(s))].filter(Boolean).join(", ");
                    return (
                      <Link
                        key={s.slug}
                        href={`/archive/${year}/${s.slug}`}
                        className="set-block"
                        style={{ top: (start - startMin) * PX_PER_MIN, height: dur * PX_PER_MIN - 3 }}
                      >
                        <span className="liner block whitespace-nowrap text-xs tabular-nums">
                          {TIME.format(new Date(s.scheduled_start!))}
                        </span>
                        <span className="text-sm font-extrabold leading-tight line-clamp-2">{s.billed_name}</span>
                        {extra ? <span className="liner block text-xs">{extra}</span> : null}
                      </Link>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default async function EditionPage({ params }: { params: { year: string } }) {
  const year = Number(params.year);
  if (!Number.isInteger(year)) notFound();

  const supabase = createClient();
  const { data: edition } = await supabase
    .from("editions")
    .select("id, year, name, is_cancelled")
    .eq("year", year)
    .maybeSingle();

  if (!edition) notFound();

  const { data: rows } = await supabase
    .from("sets")
    .select(
      "slug, billed_name, set_kind, is_surprise, scheduled_start, scheduled_end, billed_artist_id, stages(name, sort_order), events!inner(kind, date, edition_id), setlist_entries(count)"
    )
    .eq("events.edition_id", edition.id)
    .order("scheduled_start", { ascending: true, nullsFirst: false })
    .returns<SetRow[]>();

  const sets = rows ?? [];
  const billed = sets.filter((s) => !s.is_surprise);
  const guests = sets.filter((s) => s.is_surprise);

  // Sets we can place on a timeline (have a start time and a stage).
  const scheduled = billed.filter((s) => s.scheduled_start && s.stages);
  const unscheduled = billed.filter((s) => !s.scheduled_start || !s.stages);

  // Group timeline-eligible sets by festival day.
  const days = [...new Set(scheduled.map((s) => s.events!.date))].sort();

  // Completeness: how many sets carry a setlist or a guest (recruits contributors).
  const { data: comp } = await supabase
    .from("v_edition_completeness")
    .select("total_sets, enriched_sets")
    .eq("year", year)
    .maybeSingle<{ total_sets: number; enriched_sets: number }>();

  return (
    <PressShell current="/archive" decade={decadeOf(year)}>
      <Link href="/archive" className="back">
        All years
      </Link>
      <div className="edition-head">
        <EditionSleeve
          year={year}
          sets={edition.is_cancelled ? 0 : comp?.total_sets ?? sets.length}
          documented={comp?.enriched_sets ?? 0}
          cancelled={edition.is_cancelled}
          linked={false}
        />
        <div>
          <h1>{edition.name ?? `Newport Folk ${year}`}</h1>
          <p className="details">
            {edition.is_cancelled
              ? "Cancelled."
              : sets.length === 0
                ? "Lineup to come."
                : `${billed.length} sets${guests.length ? `, ${guests.length} guests and surprises` : ""}.`}
            {!edition.is_cancelled && comp ? ` ${comp.enriched_sets} documented.` : ""}
          </p>
          {!edition.is_cancelled && sets.length === 0 ? (
            <>
              <p className="lede mt-4">The {year} lineup hasn&apos;t been announced yet. Who do you think is coming?</p>
              <Link href="/bingo" className="btn mt-4">
                Make your bingo card
              </Link>
            </>
          ) : null}
          {!edition.is_cancelled && comp ? (
            <p className="lede mt-4">
              Were you there? Open a set and add the songs or guests you remember, and its groove gets inked.
            </p>
          ) : null}
        </div>
      </div>

      {days.map((date) => (
        <DayTimeline key={date} year={year} date={date} sets={scheduled.filter((s) => s.events!.date === date)} />
      ))}

      {unscheduled.length ? (
        <section className="mt-12">
          <h2>{scheduled.length ? "Also on the bill" : "The bill"}</h2>
          <ul className={scheduled.length ? "bill bill-small" : "bill"}>
            {unscheduled.map((s, i) => (
              <li key={i} data-inked={songCount(s) > 0}>
                <Link href={`/archive/${year}/${s.slug}`}>{s.billed_name}</Link>
                {songCount(s) || s.set_kind !== "standard" ? (
                  <span className="liner">
                    {[s.set_kind !== "standard" ? s.set_kind : "", songs(songCount(s))].filter(Boolean).join(", ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {guests.length ? (
        <section className="mt-12">
          <h2>Guests and surprises</h2>
          <ul className="bill bill-small">
            {guests.map((s, i) => (
              <li key={i} data-inked={songCount(s) > 0}>
                <Link href={`/archive/${year}/${s.slug}`}>{s.billed_name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PressShell>
  );
}
