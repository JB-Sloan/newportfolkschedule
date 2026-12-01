import type { Metadata } from "next";
import { pageMeta } from "@/lib/archive-meta";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { createClient } from "@/lib/supabase/server";

/**
 * The Sit-In Graph: Newport's most-connected artists, ranked by how many
 * distinct stage-mates they've shared a set with (as guest or host), from
 * v_sit_in_graph. Each row links into that artist's page, where the full
 * "Shared a stage with" list lives.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Newport Folk sit-ins: who joins whom on stage",
  description:
    "Which artists have joined each other on stage at Newport Folk Festival, ranked by how many different stage-mates each has. From the fan-kept archive.",
  path: "/sit-ins"
});

type Edge = {
  guest_artist_id: string;
  host_artist_id: string;
  times: number;
};

export default async function SitInsIndexPage() {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("v_sit_in_graph")
    .select("guest_artist_id, host_artist_id, times")
    .returns<Edge[]>();

  const edges = data ?? [];

  // Count distinct partners + total shared sets per artist, both directions.
  const agg = new Map<string, { partners: Set<string>; times: number }>();
  const bump = (a: string, b: string, times: number) => {
    const e = agg.get(a);
    if (e) {
      e.partners.add(b);
      e.times += times;
    } else {
      agg.set(a, { partners: new Set([b]), times });
    }
  };
  for (const e of edges) {
    bump(e.guest_artist_id, e.host_artist_id, e.times);
    bump(e.host_artist_id, e.guest_artist_id, e.times);
  }

  // Names + slugs live on the artists table, not the view.
  const ids = [...agg.keys()];
  const artistById = new Map<string, { name: string; slug: string }>();
  if (ids.length) {
    const { data: artists } = await supabase
      .from("artists")
      .select("id, name, slug")
      .in("id", ids)
      .returns<{ id: string; name: string; slug: string }[]>();
    for (const a of artists ?? []) artistById.set(a.id, { name: a.name, slug: a.slug });
  }

  const ranked = [...agg.entries()]
    .map(([id, v]) => ({ id, ...artistById.get(id), partners: v.partners.size, times: v.times }))
    .filter((r): r is { id: string; name: string; slug: string; partners: number; times: number } => Boolean(r.slug))
    .sort((a, b) => b.partners - a.partners || b.times - a.times || a.name.localeCompare(b.name));

  return (
    <PressShell current="/sit-ins" decade={2010} narrow>
      <h1>Who joins whom on stage</h1>
      <p className="lede mt-5">
        {ranked.length} artists, ranked by how many different people they&apos;ve shared a Newport stage with.
      </p>

      {error ? <p className="flag flag-error mt-6">{error.message}</p> : null}

      <ol className="ranks">
        {ranked.map((r) => (
          <li key={r.id}>
            <Link href={`/artist/${r.slug}`}>{r.name}</Link>
            <span className="liner text-sm">
              {r.partners} {r.partners === 1 ? "stage-mate" : "stage-mates"}
            </span>
            <span className="bar" style={{ width: `${(r.partners / ranked[0].partners) * 100}%` }} aria-hidden="true" />
          </li>
        ))}
      </ol>

      {ranked.length === 0 && !error ? <p className="mt-6">No sit-ins recorded yet.</p> : null}

      <p className="liner note mt-10 text-sm">Guest appearances come from fans on the Inforoo forums.</p>
    </PressShell>
  );
}
