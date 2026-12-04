import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Where an old artist slug lives now, if that artist was merged into another
 * (E1-05). merge_artists() repoints older merges, so one hop is enough.
 */
export async function mergedSlug(supabase: SupabaseClient, slug: string): Promise<string | null> {
  const { data } = await supabase
    .from("artist_merges")
    .select("artists(slug)")
    .eq("from_slug", slug)
    .order("merged_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ artists: { slug: string } | null }>();
  const into = data?.artists?.slug;
  return into && into !== slug ? into : null;
}
