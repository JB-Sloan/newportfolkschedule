import type { Metadata } from "next";
import { pageMeta } from "@/lib/archive-meta";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { createClient } from "@/lib/supabase/server";

/**
 * Documented setlists: every set we hold community-sourced songs for, newest
 * first, with song and cover counts. Setlists are sparse (fragments reported
 * on the Inforoo boards), so this makes the whole corpus discoverable in one
 * place rather than only via the individual set page.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Newport Folk Festival setlists: what got played",
  description:
    "Setlists from Newport Folk Festival sets, song by song and cover by cover, reported by fans.",
  path: "/setlists"
});

type Row = {
  slug: string;
  billed_name: string;
  setlist_entries: { is_cover: boolean }[];
  events: { date: string; editions: { year: number } | null } | null;
};

export default async function SetlistsIndexPage() {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("sets")
    .select("slug, billed_name, setlist_entries!inner(is_cover), events!inner(date, editions!inner(year))")
    .returns<Row[]>();

  const rows = (data ?? [])
    .map((r) => ({
      slug: r.slug,
      name: r.billed_name,
      year: r.events?.editions?.year ?? 0,
      songs: r.setlist_entries.length,
      covers: r.setlist_entries.filter((e) => e.is_cover).length
    }))
    .sort((a, b) => b.year - a.year || b.songs - a.songs || a.name.localeCompare(b.name));

  const most = Math.max(1, ...rows.map((r) => r.songs));
  const totalSongs = rows.reduce((n, r) => n + r.songs, 0);
  const totalCovers = rows.reduce((n, r) => n + r.covers, 0);

  return (
    <PressShell current="/setlists" decade={1990} narrow>
      <h1>What got played</h1>
      <p className="lede mt-5">
        {rows.length} documented setlists, {totalSongs} songs and {totalCovers} covers, reported by fans. Longer bars
        mean more songs.
      </p>

      {error ? <p className="flag flag-error mt-6">{error.message}</p> : null}

      <ul className="ranks">
        {rows.map((r) => (
          <li key={`${r.year}-${r.slug}`}>
            <Link href={`/archive/${r.year}/${r.slug}`}>{r.name}</Link>
            <span className="liner text-sm">
              {r.year}, {r.songs} {r.songs === 1 ? "song" : "songs"}
              {r.covers ? `, ${r.covers} ${r.covers === 1 ? "cover" : "covers"}` : ""}
            </span>
            <span className="bar" style={{ width: `${(r.songs / most) * 100}%` }} aria-hidden="true" />
          </li>
        ))}
      </ul>

      {rows.length === 0 && !error ? <p className="mt-6">No setlists documented yet.</p> : null}

      <p className="liner note mt-10 text-sm">
        Setlists come from fans on the Inforoo forums and are often partial. Song order is approximate.
      </p>
    </PressShell>
  );
}
