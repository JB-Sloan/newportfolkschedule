import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Read access to The Oracle (docs/07-oracle-data.md). Everything here is
 * public-read, so it uses a cookie-less client: pages that read it can stay
 * static (ISR) instead of turning dynamic for a session lookup.
 */
export function createPublicClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

export type Tier = "lock" | "likely" | "longshot" | "dark_horse" | "ruled_out";

export const TIER_LABEL: Record<Tier, string> = {
  lock: "Lock",
  likely: "Likely",
  longshot: "Longshot",
  dark_horse: "Dark horse",
  ruled_out: "Ruled out"
};

/** One feature's share of an artist's score, frozen at scoring time. */
export type Contribution = {
  feature: string;
  name: string;
  weight: number;
  direction: "positive" | "negative";
  value: number;
  contribution: number;
  explanation: string;
  basis: string | null;
  sources: { url: string; title?: string | null; checked_on?: string | null }[] | null;
};

export type BoardRow = {
  rank: number;
  tier: Tier | null;
  score: number;
  summary: string | null;
  artist_name: string;
  artist_slug: string;
  is_confirmed: boolean;
  is_ruled_out: boolean;
  is_announced: boolean;
  confirmation_detail: string | null;
  confirmation_source_url: string | null;
  ruled_out_label: string | null;
  as_of: string;
  /** No Newport history of its own or via members: competes for first-timer slots. */
  is_newcomer: boolean;
  /** Rank within its pool (returning or first-timer). */
  pool_rank: number | null;
  breakdown?: Contribution[];
};

/** Slot arithmetic for the board (v_oracle_meta). */
export type OracleMeta = {
  edition_year: number;
  as_of: string;
  newcomer_share: number;
  likely_slots: number;
  newcomer_slots: number;
  returning_slots: number;
  newcomers_likely: number;
  returning_likely: number;
  newcomers_confirmed: number;
  returning_confirmed: number;
  newcomers_tracked: number;
};

export type RuledOut = {
  id: string;
  artist_name: string;
  artist_slug: string;
  reason: string;
  reason_label: string;
  detail: string;
  conflict_date: string | null;
  source_url: string;
  source_title: string | null;
  checked_on: string;
  is_permanent: boolean;
};

export type Confirmed = {
  artist_name: string;
  artist_slug: string;
  kind: "announced" | "statement";
  detail: string;
  source_url: string | null;
  source_title: string | null;
  confirmed_on: string;
};

export type FeatureRow = {
  feature_key: string;
  name: string;
  description: string | null;
  signed_weight: number;
  data_source: string | null;
  artists_with_signal: number;
  is_live: boolean;
  is_manual: boolean;
};

export type NewsRow = {
  id: string;
  kind: string;
  title: string;
  summary: string | null;
  url: string | null;
  published_at: string;
  is_featured: boolean;
  artist: { name: string; slug: string } | null;
  source: { title: string | null; url: string | null } | null;
};

const BOARD_COLS =
  "rank, tier, score, summary, artist_name, artist_slug, is_confirmed, is_ruled_out, is_announced, confirmation_detail, confirmation_source_url, ruled_out_label, as_of, is_newcomer, pool_rank";

type Client = ReturnType<typeof createPublicClient>;

/** Board rows in rank order. `withBreakdown` adds the per-feature reasons. */
export async function getBoard(
  supabase: Client,
  opts: { tiers?: Tier[]; limit?: number; withBreakdown?: boolean } = {}
): Promise<BoardRow[]> {
  let q = supabase
    .from("v_oracle_board")
    .select(opts.withBreakdown ? `${BOARD_COLS}, breakdown` : BOARD_COLS)
    .order("rank")
    .order("artist_name");
  if (opts.tiers) q = q.in("tier", opts.tiers);
  if (opts.limit) q = q.limit(opts.limit);
  const { data, error } = await q.returns<BoardRow[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ ...r, score: Number(r.score) }));
}

export async function getArtistOracle(supabase: Client, slug: string): Promise<BoardRow | null> {
  const { data, error } = await supabase
    .from("v_oracle_board")
    .select(`${BOARD_COLS}, breakdown`)
    .eq("artist_slug", slug)
    .maybeSingle()
    .returns<BoardRow>();
  if (error) throw new Error(error.message);
  return data ? { ...data, score: Number(data.score) } : null;
}

export async function getMeta(supabase: Client): Promise<OracleMeta | null> {
  const { data, error } = await supabase.from("v_oracle_meta").select("*").maybeSingle().returns<OracleMeta>();
  if (error) throw new Error(error.message);
  return data ? { ...data, newcomer_share: Number(data.newcomer_share) } : null;
}

export type Festival = {
  festival: string;
  name: string;
  timing: string;
  years: string;
  sample_n: number;
  base_rate: number;
  p_same: number;
  p_next: number | null;
  lift_same: number;
  lift_next: number | null;
  strength_same: number;
  strength_next: number | null;
  examples: string | null;
  source_urls: string[];
};

/** Measured festival crossover with Newport (v_oracle_festivals, 0030). */
export async function getFestivals(supabase: Client): Promise<Festival[]> {
  const { data, error } = await supabase.from("v_oracle_festivals").select("*").returns<Festival[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((f) => ({
    ...f,
    base_rate: Number(f.base_rate),
    p_same: Number(f.p_same),
    p_next: f.p_next == null ? null : Number(f.p_next),
    lift_same: Number(f.lift_same),
    lift_next: f.lift_next == null ? null : Number(f.lift_next),
    strength_same: Number(f.strength_same),
    strength_next: f.strength_next == null ? null : Number(f.strength_next)
  }));
}

export async function getRuledOut(supabase: Client): Promise<RuledOut[]> {
  const { data, error } = await supabase
    .from("v_oracle_ruled_out")
    .select("id, artist_name, artist_slug, reason, reason_label, detail, conflict_date, source_url, source_title, checked_on, is_permanent")
    .order("is_permanent")
    .order("conflict_date", { ascending: true, nullsFirst: false })
    .order("artist_name")
    .returns<RuledOut[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getConfirmed(supabase: Client): Promise<Confirmed[]> {
  const { data, error } = await supabase
    .from("v_oracle_confirmed")
    .select("artist_name, artist_slug, kind, detail, source_url, source_title, confirmed_on")
    .order("confirmed_on", { ascending: false })
    .returns<Confirmed[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getFeatures(supabase: Client): Promise<FeatureRow[]> {
  const { data, error } = await supabase
    .from("v_oracle_features")
    .select("feature_key, name, description, signed_weight, data_source, artists_with_signal, is_live, is_manual")
    .order("feature_key")
    .returns<FeatureRow[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((f) => ({ ...f, signed_weight: Number(f.signed_weight) }));
}

/** Published news, newest first. Suppressed items (pending review) never show. */
export async function getNews(supabase: Client, limit = 60): Promise<NewsRow[]> {
  const { data, error } = await supabase
    .from("news_items")
    .select("id, kind, title, summary, url, published_at, is_featured, artist:artists(name, slug), source:sources(title, url)")
    .eq("is_suppressed", false)
    .order("published_at", { ascending: false })
    .limit(limit)
    .returns<NewsRow[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export const NEWS_KIND_LABEL: Record<string, string> = {
  release: "New music",
  release_announcement: "Album news",
  tour: "Tour dates",
  festival_booking: "Festival booking",
  press: "Press",
  award: "Award",
  sit_in_elsewhere: "Sit-in",
  obituary: "In memoriam",
  other: "News"
};

/** "Nov 29, 2026" from an ISO date or timestamp, in the festival's time zone. */
export function formatDay(iso: string): string {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}
