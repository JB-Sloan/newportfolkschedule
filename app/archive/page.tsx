import type { Metadata } from "next";
import { pageMeta } from "@/lib/archive-meta";
import { EditionSleeve } from "@/components/EditionSleeve";
import { decadeOf, PressShell } from "@/components/PressShell";
import { SearchBox } from "@/components/SearchBox";
import { createClient } from "@/lib/supabase/server";

/**
 * The Archive index: every edition we hold, newest first, as a wall of record
 * sleeves grouped by decade. Reads the seeded editions/sets from Supabase.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Newport Folk Festival archive: every lineup since 1959",
  description:
    "Every Newport Folk Festival lineup from 1959 to today, year by year: who played, who sat in, and what got played. An unofficial archive kept by fans.",
  path: "/archive"
});

type EditionRow = {
  year: number;
  name: string | null;
  is_cancelled: boolean;
  events: { sets: { count: number }[] }[];
};
type CompRow = { year: number; total_sets: number; enriched_sets: number };

export default async function ArchiveIndexPage() {
  const supabase = createClient();

  const [{ data, error }, { data: comp }] = await Promise.all([
    supabase
      .from("editions")
      .select("year, name, is_cancelled, events(sets(count))")
      .order("year", { ascending: false })
      .returns<EditionRow[]>(),
    supabase.from("v_edition_completeness").select("year, total_sets, enriched_sets").returns<CompRow[]>()
  ]);

  const documented = new Map((comp ?? []).map((c) => [c.year, c.enriched_sets]));
  const editions = (data ?? []).map((e) => ({
    year: e.year,
    cancelled: e.is_cancelled,
    sets: (e.events ?? []).reduce((n, ev) => n + (ev.sets?.[0]?.count ?? 0), 0),
    documented: documented.get(e.year) ?? 0
  }));

  const decades = new Map<number, typeof editions>();
  for (const e of editions) {
    const list = decades.get(decadeOf(e.year)) ?? [];
    list.push(e);
    decades.set(decadeOf(e.year), list);
  }
  const groups = [...decades.entries()].sort((a, b) => b[0] - a[0]);

  const held = editions.filter((e) => !e.cancelled && e.sets > 0);
  const totalSets = held.reduce((n, e) => n + e.sets, 0);
  const totalDocumented = held.reduce((n, e) => n + e.documented, 0);
  const first = held.at(-1)?.year;

  return (
    <PressShell current="/archive">
      <h1>Newport Folk, year by year</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:items-end">
        <p className="lede">
          {held.length} festivals{first ? ` since ${first}` : ""}, kept by the people who were there. Each groove on a
          sleeve is a set. The heavy ones have a setlist or a guest on record: {totalDocumented.toLocaleString()} of{" "}
          {totalSets.toLocaleString()} so far.
        </p>
        <SearchBox />
      </div>

      {error ? <p className="flag flag-error mt-6">{error.message}</p> : null}

      <div className="mt-12 grid gap-10">
        {groups.map(([decade, list], i) => {
          const oldest = list[list.length - 1].year;
          const older = groups[i + 1]?.[1][0].year;
          const gap = older !== undefined && oldest - older > 1 ? [older + 1, oldest - 1] : null;
          return (
            <div key={decade} className="grid gap-10">
              <section className="decade" data-decade={decade} aria-label={`${decade}s`}>
                <h2>{decade}s</h2>
                <div className="sleeves">
                  {list.map((e) => (
                    <EditionSleeve key={e.year} {...e} />
                  ))}
                </div>
              </section>
              {gap ? (
                <p className="liner note text-center">
                  {gap[0] === gap[1] ? gap[0] : `${gap[0]}–${gap[1]}`}: no festival in the archive
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </PressShell>
  );
}
