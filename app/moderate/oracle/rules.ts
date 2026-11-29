import type { Database } from "@/lib/supabase/database.types";

/**
 * Shared by the Oracle moderator page, its client forms and its server
 * actions. Mirrors the constraints in 0024_oracle_scoring.sql so a bad row is
 * caught with a readable message before the database rejects it.
 */
export type Reason = Database["public"]["Enums"]["oracle_ruled_out_reason"];

export const REASONS: { value: Reason; label: string }[] = [
  { value: "tour_conflict", label: "Booked elsewhere festival weekend" },
  { value: "deceased", label: "Deceased" },
  { value: "retired", label: "Retired" },
  { value: "disbanded", label: "Disbanded" },
  { value: "hiatus", label: "On hiatus" },
  { value: "other", label: "Other" }
];

export const REASON_LABEL = Object.fromEntries(REASONS.map((r) => [r.value, r.label])) as Record<Reason, string>;

/** Which scope a reason starts on. Tour conflicts must be edition-specific; deaths must be permanent. */
export const DEFAULT_PERMANENT: Record<Reason, boolean> = {
  tour_conflict: false,
  deceased: true,
  retired: true,
  disbanded: true,
  hiatus: false,
  other: false
};

/** Computed from the archive; evidence for these would double-count (0024 check constraint). */
export const COMPUTED_FEATURES = new Set([
  "F01_prior_history",
  "F03_availability_conflict",
  "F06_orbit_centrality",
  "F20_crowd_pick_rate",
  "F21_recency_cooldown"
]);

export const MAX_DETAIL = 500;
export const MAX_PLACE = 200;
export const MAX_SOURCE_TITLE = 300;
export const MAX_EXPLANATION = 300;
export const MAX_NOTE = 500;

export const isHttpUrl = (s: string) => s.length <= 1000 && /^https?:\/\/\S+\.\S+$/i.test(s);
export const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** "2026-11-29" -> "Nov 29, 2026", without the viewer's time zone shifting the day. */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  });
}
