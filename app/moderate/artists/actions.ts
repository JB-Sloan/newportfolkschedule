"use server";

import { revalidatePath } from "next/cache";
import { ALIAS_TYPES, type AliasType } from "@/lib/artist-merge";
import { isUuid } from "@/lib/bingo";
import { requireModerator } from "@/lib/supabase/moderator";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
export type ArtistPick = { id: string; name: string; slug: string };
export type MergeCounts = Record<string, number>;

const fail = (error: string): Fail => ({ ok: false, error });

async function moderatorClient(): Promise<{ supabase: ReturnType<typeof createClient> } | { error: string }> {
  const supabase = createClient();
  const gate = await requireModerator(supabase);
  return "error" in gate ? { error: gate.error } : { supabase };
}

/** Artists whose name contains the search text, closest first. */
export async function searchArtists(input: { q: string }): Promise<{ ok: true; artists: ArtistPick[] } | Fail> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  const q = String(input.q ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (q.length < 2) return { ok: true, artists: [] };
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const { data, error } = await mod.supabase
    .from("artists")
    .select("id, name, slug")
    .ilike("name", pattern)
    .order("name")
    .limit(25);
  if (error) return fail(error.message);
  const lower = q.toLowerCase();
  const rank = (n: string) => (n.toLowerCase() === lower ? 0 : n.toLowerCase().startsWith(lower) ? 1 : 2);
  const artists = (data ?? []).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)).slice(0, 8);
  return { ok: true, artists };
}

/** What a merge would move, without changing anything. */
export async function previewMerge(input: {
  fromId: string;
  intoId: string;
}): Promise<{ ok: true; counts: MergeCounts } | Fail> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  if (!isUuid(input.fromId) || !isUuid(input.intoId)) return fail("Pick two artists.");
  if (input.fromId === input.intoId) return fail("Pick two different artists.");
  const { data, error } = await mod.supabase.rpc("merge_artists_preview", { p_from: input.fromId, p_into: input.intoId });
  if (error) return fail(error.message);
  if (!data || typeof data !== "object" || Array.isArray(data)) return fail("You don't have moderator access.");
  return { ok: true, counts: data as MergeCounts };
}

export async function mergeArtists(input: {
  fromId: string;
  intoId: string;
  aliasType: AliasType;
  note: string;
}): Promise<{ ok: true; slug: string } | Fail> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  const { supabase } = mod;
  if (!isUuid(input.fromId) || !isUuid(input.intoId)) return fail("Pick two artists.");
  if (!ALIAS_TYPES.includes(input.aliasType)) return fail("Pick how the old name relates to the new one.");

  const { data: pair, error: pairError } = await supabase
    .from("artists")
    .select("id, slug")
    .in("id", [input.fromId, input.intoId]);
  if (pairError) return fail(pairError.message);
  const fromSlug = pair?.find((a) => a.id === input.fromId)?.slug;
  const intoSlug = pair?.find((a) => a.id === input.intoId)?.slug;
  if (!fromSlug || !intoSlug) return fail("One of those artists no longer exists.");

  const { error } = await supabase.rpc("merge_artists", {
    p_from: input.fromId,
    p_into: input.intoId,
    p_alias_type: input.aliasType,
    p_note: String(input.note ?? "").trim().slice(0, 500) || undefined
  });
  if (error) return fail(error.message);

  for (const path of [
    "/moderate/artists",
    `/artist/${fromSlug}`,
    `/artist/${intoSlug}`,
    `/oracle/${fromSlug}`,
    `/oracle/${intoSlug}`,
    "/oracle",
    "/archive"
  ]) {
    revalidatePath(path);
  }
  return { ok: true, slug: intoSlug };
}
