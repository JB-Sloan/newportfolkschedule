import { slugify } from "./slug";

/** How a merged-away name relates to the artist kept (artist_aliases.alias_type). */
export const ALIAS_TYPES = ["former_name", "aka", "misspelling", "stage_name", "legal_name"] as const;
export type AliasType = (typeof ALIAS_TYPES)[number];

export const ALIAS_LABEL: Record<AliasType, string> = {
  former_name: "Former name",
  aka: "Also known as",
  misspelling: "Misspelling",
  stage_name: "Stage name",
  legal_name: "Legal name"
};

/** merge_artists_preview() keys, in display order. */
export const COUNT_LABEL: [key: string, label: string][] = [
  ["sets_billed", "billed sets"],
  ["performances", "performance credits"],
  ["performance_clashes", "credits both already share (dropped)"],
  ["aliases", "aliases"],
  ["memberships", "band memberships"],
  ["songs", "songs"],
  ["covers", "covers of their songs"],
  ["fan_requests", "fan requests"],
  ["news", "news stories"],
  ["oracle_rows", "Oracle research rows"],
  ["announcements", "lineup announcements"],
  ["bingo_squares", "bingo picks"],
  ["bingo_clashes", "bingo cards holding both"]
];

const IGNORED = new Set(["and", "the", "a", "an", "his", "her", "their", "band"]);

/**
 * A loose key for spotting duplicate artists: case, accents, punctuation,
 * "&"/"and", a leading "The" and "his band" style filler don't count.
 * "Jonny Corndawg" and "Jonny Fritz" don't match: those need a moderator.
 */
export function duplicateKey(name: string): string {
  return slugify(name)
    .split("-")
    .filter((w) => w && !IGNORED.has(w))
    .join("");
}

/** Groups of two or more artists that share a duplicate key, largest first. */
export function findDuplicates<T extends { id: string; name: string }>(artists: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const a of artists) {
    const key = duplicateKey(a.name);
    if (key.length < 3) continue;
    const g = groups.get(key);
    if (g) g.push(a);
    else groups.set(key, [a]);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => a.name.localeCompare(b.name)))
    .sort((a, b) => b.length - a.length || a[0].name.localeCompare(b[0].name));
}
