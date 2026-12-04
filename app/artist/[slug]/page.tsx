import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { decadeOf, PressShell } from "@/components/PressShell";
import { getArtistMeta, pageMeta, yearSpan } from "@/lib/archive-meta";
import { mergedSlug } from "@/lib/supabase/merges";
import { createClient } from "@/lib/supabase/server";

/**
 * Artist page: identity + full Newport appearance history from
 * v_artist_appearances (every set they're credited on, across all editions).
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const a = await getArtistMeta(params.slug);
  if (!a) return { title: "Artist not found", robots: { index: false } };
  const n = a.years.length;
  const k = a.stageMates;
  const mates = k ? ` Shared the stage with ${k} ${k === 1 ? "artist" : "artists"} in documented sit-ins.` : "";
  const path = `/artist/${params.slug}`;
  if (!n) {
    return pageMeta({
      title: `${a.name} and Newport Folk Festival`,
      description: `${a.name} hasn't played Newport Folk yet, as far as the fan-kept archive knows.${mates}`,
      path,
      ownImage: true
    });
  }
  const first = a.years[0];
  const last = a.years[n - 1];
  return pageMeta({
    title:
      n === 1
        ? `${a.name} at Newport Folk Festival ${first}`
        : `${a.name} at Newport Folk Festival: ${n} appearances, ${yearSpan(first, last)}`,
    description:
      (n === 1
        ? `${a.name} played Newport Folk Festival in ${first}.`
        : n <= 5
          ? `${a.name} has played Newport Folk Festival ${n} times: ${a.years.join(", ")}.`
          : `${a.name} has played Newport Folk Festival ${n} times, from ${first} to ${last}.`) +
      `${mates} From the fan-kept archive.`,
    path,
    ownImage: true
  });
}

type Appearance = {
  role: string;
  billed_name: string;
  set_kind: string;
  event_kind: string;
  edition_year: number;
  stage_name: string | null;
};

export default async function ArtistPage({ params }: { params: { slug: string } }) {
  const supabase = createClient();

  const { data: artist } = await supabase
    .from("artists")
    .select("id, name, artist_type, bio, official_url, is_newport_alum")
    .eq("slug", params.slug)
    .maybeSingle();

  if (!artist) {
    const moved = await mergedSlug(supabase, params.slug);
    if (moved) permanentRedirect(`/artist/${moved}`);
    notFound();
  }

  const { data: rows } = await supabase
    .from("v_artist_appearances")
    .select("role, billed_name, set_kind, event_kind, edition_year, stage_name")
    .eq("artist_id", artist.id)
    .order("edition_year", { ascending: false })
    .returns<Appearance[]>();

  const appearances = rows ?? [];
  const years = [...new Set(appearances.map((a) => a.edition_year))];

  const { data: reqRows } = await supabase
    .from("artist_requests")
    .select("festival_year")
    .eq("artist_id", artist.id)
    .returns<{ festival_year: number }[]>();
  const requests = (reqRows ?? []).length;
  const requestYears = [...new Set((reqRows ?? []).map((r) => r.festival_year))].sort((a, b) => b - a);

  // Sit-in graph: everyone this artist has shared a stage with (as guest or host).
  const [{ data: asGuest }, { data: asHost }] = await Promise.all([
    supabase.from("v_sit_in_graph").select("host_artist_id, times, first_year, last_year").eq("guest_artist_id", artist.id).returns<{ host_artist_id: string; times: number; first_year: number; last_year: number }[]>(),
    supabase.from("v_sit_in_graph").select("guest_artist_id, times, first_year, last_year").eq("host_artist_id", artist.id).returns<{ guest_artist_id: string; times: number; first_year: number; last_year: number }[]>()
  ]);
  const collabAgg = new Map<string, { times: number; first: number; last: number }>();
  for (const r of asGuest ?? []) collabAgg.set(r.host_artist_id, { times: r.times, first: r.first_year, last: r.last_year });
  for (const r of asHost ?? []) {
    const e = collabAgg.get(r.guest_artist_id);
    if (e) { e.times += r.times; e.first = Math.min(e.first, r.first_year); e.last = Math.max(e.last, r.last_year); }
    else collabAgg.set(r.guest_artist_id, { times: r.times, first: r.first_year, last: r.last_year });
  }
  let collaborators: { name: string; slug: string; times: number; first: number; last: number }[] = [];
  if (collabAgg.size) {
    const { data: names } = await supabase.from("artists").select("id, name, slug").in("id", [...collabAgg.keys()]).returns<{ id: string; name: string; slug: string }[]>();
    collaborators = (names ?? [])
      .map((a) => ({ name: a.name, slug: a.slug, ...collabAgg.get(a.id)! }))
      .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
  }

  return (
    <PressShell decade={decadeOf(years.length ? years[years.length - 1] : 2020)}>
      <h1 className="[overflow-wrap:anywhere]">{artist.name}</h1>
      <p className="details">
        {appearances.length
          ? `${appearances.length} Newport ${appearances.length === 1 ? "appearance" : "appearances"} across ${years.length} ${years.length === 1 ? "year" : "years"}.`
          : "No Newport appearances on record."}
        {requests ? ` Fans on the Inforoo boards have asked for them ${requests === 1 ? "once" : `${requests} times`}${requestYears.length ? ` (${requestYears.join(", ")})` : ""}.` : ""}
      </p>
      {artist.bio ? <p className="lede mt-5">{artist.bio}</p> : null}

      {appearances.length ? (
        <section className="mt-12">
          <h2>At Newport</h2>
          <ul className="sleeves mt-4">
            {years.map((y) => {
              const here = appearances.filter((a) => a.edition_year === y);
              return (
                <li key={y} data-decade={decadeOf(y)}>
                  <Link href={`/archive/${y}`} className="sleeve" aria-label={`${y}: ${here.map((a) => a.billed_name).join(", ")}`}>
                    <span className="numeral" aria-hidden="true">
                      {String(y).slice(2)}
                    </span>
                    <span className="legend" aria-hidden="true">
                      <span className="liner">{y}</span>
                      {here.slice(0, 2).map((a, i) => (
                        <span key={i} className="mr-2 font-bold leading-tight line-clamp-2">
                          {[a.billed_name, a.stage_name, a.event_kind === "aftershow" ? "aftershow" : ""].filter(Boolean).join(", ")}
                        </span>
                      ))}
                      {here.length > 2 ? <span>and {here.length - 2} more</span> : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {collaborators.length ? (
        <section className="mt-12">
          <h2>Shared a stage with</h2>
          <ul className="bill bill-small">
            {collaborators.map((c, i) => (
              <li key={i}>
                <Link href={`/artist/${c.slug}`}>{c.name}</Link>
                {c.times > 1 ? <span className="liner">{c.times} times</span> : null}
              </li>
            ))}
          </ul>
          <p className="liner note mt-4 text-sm">From documented sit-ins and guest appearances.</p>
        </section>
      ) : null}

      {artist.official_url ? (
        <a className="text-link mt-10 inline-block" href={artist.official_url} target="_blank" rel="noreferrer">
          Official or reference link
        </a>
      ) : null}
    </PressShell>
  );
}
