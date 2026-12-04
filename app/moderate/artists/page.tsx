import type { Metadata } from "next";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { ALIAS_LABEL, findDuplicates, type AliasType } from "@/lib/artist-merge";
import { loadArtists } from "@/lib/supabase/artists";
import { requireModerator } from "@/lib/supabase/moderator";
import { createClient } from "@/lib/supabase/server";
import { MergeTool } from "./MergeTool";

/**
 * Merge duplicate artists (E1-05). Everything that points at the duplicate
 * moves to the artist kept, the old name becomes an alias, and old links
 * redirect.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Merge artists", robots: { index: false } };

const MAX_GROUPS = 40;

type MergeRow = {
  id: string;
  from_name: string;
  alias_type: string;
  note: string | null;
  merged_at: string;
  artists: { name: string; slug: string } | null;
};

export default async function MergeArtistsPage() {
  const supabase = createClient();
  const gate = await requireModerator(supabase);
  if ("error" in gate) {
    return (
      <PressShell narrow>
        <h1>Merge artists</h1>
        <p className="lede mt-4">{gate.error}</p>
        {gate.error === "Please sign in." ? (
          <Link href="/login?next=/moderate/artists" className="mt-3 inline-block text-sm font-bold underline">
            Sign in
          </Link>
        ) : null}
      </PressShell>
    );
  }

  const [loaded, { data: merges }] = await Promise.all([
    loadArtists(supabase),
    supabase
      .from("artist_merges")
      .select("id, from_name, alias_type, note, merged_at, artists(name, slug)")
      .order("merged_at", { ascending: false })
      .limit(20)
      .returns<MergeRow[]>()
  ]);
  const groups = "error" in loaded ? [] : findDuplicates(loaded.artists);

  return (
    <PressShell narrow>
      <Link href="/moderate" className="back">
        Moderation
      </Link>
      <h1>Merge artists</h1>
      <p className="lede mt-4">
        Merging moves every set, credit, song, request and bingo pick to the artist you keep. The old name becomes an
        alias and its page redirects. This can&apos;t be undone.
      </p>

      {"error" in loaded ? <p className="flag flag-error mt-4">{loaded.error}</p> : null}

      <MergeTool
        groups={groups.slice(0, MAX_GROUPS).map((g) => g.map((a) => ({ id: a.id, name: a.name, slug: a.slug })))}
        moreGroups={Math.max(0, groups.length - MAX_GROUPS)}
      />

      <h2 className="mt-12">Recent merges</h2>
      {merges?.length ? (
        <ul className="mt-4 space-y-2 text-sm">
          {merges.map((m) => (
            <li key={m.id} className="bg-white p-3">
              <strong>{m.from_name}</strong> into{" "}
              {m.artists ? (
                <Link href={`/artist/${m.artists.slug}`} className="font-bold underline">
                  {m.artists.name}
                </Link>
              ) : (
                "a deleted artist"
              )}
              <span className="text-note">
                {" "}
                · {ALIAS_LABEL[m.alias_type as AliasType] ?? m.alias_type} ·{" "}
                {new Date(m.merged_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              </span>
              {m.note ? <p className="mt-1 text-note">{m.note}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-note">No merges yet.</p>
      )}
    </PressShell>
  );
}
