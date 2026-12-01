import type { Metadata } from "next";
import { pageMeta } from "@/lib/archive-meta";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { createClient } from "@/lib/supabase/server";

/**
 * The Oracle: who the Inforoo boards begged for. Ranks artists by total
 * fan demand (wishes + requests) aggregated across festival years, from
 * v_artist_demand. Each row links to that artist's page.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Who fans want at Newport Folk Festival",
  description:
    "The artists Newport Folk fans have asked for most on the Inforoo boards, ranked by requests.",
  path: "/wishlists"
});

type DemandRow = {
  artist_id: string;
  artist_name: string;
  festival_year: number;
  demand_count: number;
};

export default async function WishlistsIndexPage() {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("v_artist_demand")
    .select("artist_id, artist_name, festival_year, demand_count")
    .returns<DemandRow[]>();

  const rows = data ?? [];

  // Aggregate demand per artist across all years.
  const agg = new Map<string, { name: string; total: number; years: Set<number> }>();
  for (const r of rows) {
    const e = agg.get(r.artist_id);
    if (e) {
      e.total += r.demand_count;
      e.years.add(r.festival_year);
    } else {
      agg.set(r.artist_id, { name: r.artist_name, total: r.demand_count, years: new Set([r.festival_year]) });
    }
  }

  // Slugs live on the artists table, not the view — resolve them for linking.
  const ids = [...agg.keys()];
  const slugById = new Map<string, string>();
  if (ids.length) {
    const { data: artists } = await supabase
      .from("artists")
      .select("id, slug")
      .in("id", ids)
      .returns<{ id: string; slug: string }[]>();
    for (const a of artists ?? []) slugById.set(a.id, a.slug);
  }

  const ranked = [...agg.entries()]
    .map(([id, v]) => ({ id, slug: slugById.get(id), ...v }))
    .filter((r) => r.slug)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const totalRequests = rows.reduce((n, r) => n + r.demand_count, 0);

  return (
    <PressShell current="/wishlists" decade={2000} narrow>
      <h1>Who the boards begged for</h1>
      <p className="lede mt-5">
        {ranked.length} artists and {totalRequests.toLocaleString()} requests from the Inforoo boards. Think one of them
        is coming?{" "}
        <Link href="/bingo" className="text-link">
          Put them on your bingo card
        </Link>
        .
      </p>

      {error ? <p className="flag flag-error mt-6">{error.message}</p> : null}

      <ol className="ranks">
        {ranked.map((r) => {
          const years = [...r.years].sort((a, b) => b - a);
          return (
            <li key={r.id}>
              <Link href={`/artist/${r.slug}`}>{r.name}</Link>
              <span className="liner text-sm">
                {r.total} {r.total === 1 ? "request" : "requests"},{" "}
                {years.length === 1 ? years[0] : `${years[years.length - 1]}–${years[0]}`}
              </span>
              <span className="bar" style={{ width: `${(r.total / ranked[0].total) * 100}%` }} aria-hidden="true" />
            </li>
          );
        })}
      </ol>

      {ranked.length === 0 && !error ? <p className="mt-6">No fan requests recorded yet.</p> : null}

      <p className="liner note mt-10 text-sm">Requests come from Newport Folk threads on the Inforoo forums.</p>
    </PressShell>
  );
}
