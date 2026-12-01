import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PressShell } from "@/components/PressShell";
import { SearchBox } from "@/components/SearchBox";
import { escapeLike, rankByName } from "@/lib/artist-search";

/**
 * Artist search. Substring match on artist name (case-insensitive), re-ranked
 * so exact and prefix matches lead. Covers the 1,000+ artists in the graph.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search artists", robots: { index: false, follow: true } };

type Artist = { slug: string; name: string; artist_type: string; is_newport_alum: boolean };

export default async function SearchPage({ searchParams }: { searchParams: { q?: string } }) {
  const q = (searchParams.q ?? "").trim();
  const supabase = createClient();

  let results: Artist[] = [];
  if (q) {
    const { data } = await supabase
      .from("artists")
      .select("slug, name, artist_type, is_newport_alum")
      .ilike("name", `%${escapeLike(q)}%`)
      .limit(60)
      .returns<Artist[]>();
    results = rankByName(data ?? [], q);
  }

  return (
    <PressShell narrow>
      <h1>Search artists</h1>
      <div className="mt-6">
        <SearchBox initial={q} autoFocus={!q} />
      </div>

      {q ? (
        results.length ? (
          <>
            <p className="liner mt-6">
              {results.length}
              {results.length === 60 ? "+" : ""} {results.length === 1 ? "result" : "results"} for “{q}”
            </p>
            <ul className="ranks" style={{ marginTop: "1rem" }}>
              {results.map((a) => (
                <li key={a.slug}>
                  <Link href={`/artist/${a.slug}`}>{a.name}</Link>
                  <span className="liner text-sm">{a.is_newport_alum ? "Newport alum" : ""}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-6">No artists match “{q}”.</p>
        )
      ) : (
        <p className="mt-6">Type a name to search every artist in the archive.</p>
      )}
    </PressShell>
  );
}
