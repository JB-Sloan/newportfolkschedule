import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Archive facts for page metadata and link-preview images. Kept free of the
 * planner's data so the edge image routes stay small.
 */

/** Names as a readable list: "A, B, C and more". */
export function nameList(names: string[], max = 5): string {
  const shown = names.slice(0, max);
  if (names.length > max) return `${shown.join(", ")} and more`;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

export function yearSpan(first: number, last: number): string {
  return first === last ? String(first) : `${first}–${last}`;
}

// ---------------------------------------------------------------------------
// Loaders shared by generateMetadata and the opengraph-image routes. Cached per
// request so the two don't query twice.
// ---------------------------------------------------------------------------

export type EditionMeta = {
  year: number;
  isCancelled: boolean;
  isUpcoming: boolean;
  setCount: number;
  names: string[];
};

export const getEditionMeta = cache(async (year: number): Promise<EditionMeta | null> => {
  if (!Number.isInteger(year)) return null;
  const supabase = createPublicClient();
  const { data: edition } = await supabase.from("editions").select("id, year, is_cancelled").eq("year", year).maybeSingle();
  if (!edition) return null;
  const { data: rows } = await supabase
    .from("sets")
    .select("billed_name, is_surprise, scheduled_start, events!inner(edition_id)")
    .eq("events.edition_id", edition.id)
    .returns<{ billed_name: string; is_surprise: boolean; scheduled_start: string | null }[]>();
  const sets = rows ?? [];
  const billed = sets.filter((s) => !s.is_surprise);
  // With set times, the last sets of the night (headliners) lead; otherwise keep the bill's order.
  const ordered = billed.some((s) => s.scheduled_start)
    ? [...billed].sort((a, b) => (b.scheduled_start ?? "").localeCompare(a.scheduled_start ?? ""))
    : billed;
  return {
    year: edition.year,
    isCancelled: edition.is_cancelled,
    isUpcoming: !edition.is_cancelled && sets.length === 0,
    setCount: billed.length,
    names: [...new Set(ordered.map((s) => s.billed_name))]
  };
});

export type SetMeta = {
  year: number;
  name: string;
  stage: string | null;
  date: string | null;
  songs: number;
  guests: string[];
  isSurprise: boolean;
};

const GUEST_ROLES = new Set(["sit_in", "guest_vocal", "surprise_guest"]);

export const getSetMeta = cache(async (year: number, slug: string): Promise<SetMeta | null> => {
  if (!Number.isInteger(year)) return null;
  const supabase = createPublicClient();
  const { data: edition } = await supabase.from("editions").select("id").eq("year", year).maybeSingle();
  if (!edition) return null;
  const { data: set } = await supabase
    .from("sets")
    .select(
      "billed_name, is_surprise, stages(name), events!inner(date, edition_id), performances(role, status, artists(name)), setlist_entries(count)"
    )
    .eq("events.edition_id", edition.id)
    .eq("slug", slug)
    .limit(1)
    .maybeSingle<{
      billed_name: string;
      is_surprise: boolean;
      stages: { name: string } | null;
      events: { date: string | null } | null;
      performances: { role: string; status: string; artists: { name: string } | null }[];
      setlist_entries: { count: number }[];
    }>();
  if (!set) return null;
  return {
    year,
    name: set.billed_name,
    stage: set.stages?.name ?? null,
    date: set.events?.date ?? null,
    songs: set.setlist_entries?.[0]?.count ?? 0,
    guests: [
      ...new Set(
        set.performances
          .filter((p) => GUEST_ROLES.has(p.role) && p.status === "confirmed" && p.artists)
          .map((p) => p.artists!.name)
      )
    ],
    isSurprise: set.is_surprise
  };
});

export type ArtistMeta = { name: string; years: number[]; stageMates: number };

export const getArtistMeta = cache(async (slug: string): Promise<ArtistMeta | null> => {
  const supabase = createPublicClient();
  const { data: artist } = await supabase.from("artists").select("id, name").eq("slug", slug).maybeSingle();
  if (!artist) return null;
  const [{ data: rows }, { data: asGuest }, { data: asHost }] = await Promise.all([
    supabase.from("v_artist_appearances").select("edition_year").eq("artist_id", artist.id),
    supabase.from("v_sit_in_graph").select("host_artist_id").eq("guest_artist_id", artist.id),
    supabase.from("v_sit_in_graph").select("guest_artist_id").eq("host_artist_id", artist.id)
  ]);
  const years = [...new Set((rows ?? []).map((r) => r.edition_year).filter((y): y is number => typeof y === "number"))].sort(
    (a, b) => a - b
  );
  const mates = new Set([
    ...(asGuest ?? []).map((r) => r.host_artist_id),
    ...(asHost ?? []).map((r) => r.guest_artist_id)
  ]);
  return { name: artist.name, years, stageMates: mates.size };
});

/** "Fort Stage" stays as is; "Quad" becomes "Quad stage". */
export const stageLabel = (stage: string) => (/ stage$/i.test(stage) ? stage : `${stage} stage`);

/** "Jul 25, 2026" from a date column, without time-zone drift. */
export function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  });
}
