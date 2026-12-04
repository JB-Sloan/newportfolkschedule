/** Fan wishes (E8-02): topics of kind 'wishlist', ranked by upvotes. */

export const WISH_TYPES = ["come_back", "first_timer", "sit_in", "tribute"] as const;
export type WishType = (typeof WISH_TYPES)[number];

export const WISH_TYPE: Record<WishType, { label: string; hint: string; placeholder: string }> = {
  come_back: { label: "Come back", hint: "An act who has played Newport before", placeholder: "Mavis Staples" },
  first_timer: { label: "First time", hint: "Someone who has never played Newport", placeholder: "Joanna Newsom" },
  sit_in: { label: "Sit-in", hint: "One artist joining another's set", placeholder: "Gillian Welch with Billy Strings" },
  tribute: { label: "Tribute", hint: "A set honoring someone", placeholder: "A John Prine tribute" }
};

export const WISH_STATUSES = ["still_dreaming", "discussed", "happened", "no_longer_possible"] as const;
export type WishStatus = (typeof WISH_STATUSES)[number];

export const WISH_STATUS_LABEL: Record<WishStatus, string> = {
  still_dreaming: "Still dreaming",
  discussed: "Discussed",
  happened: "It happened",
  no_longer_possible: "No longer possible"
};

export const MAX_WISH = 120;

export function isWishType(v: unknown): v is WishType {
  return typeof v === "string" && (WISH_TYPES as readonly string[]).includes(v);
}

export function isWishStatus(v: unknown): v is WishStatus {
  return typeof v === "string" && (WISH_STATUSES as readonly string[]).includes(v);
}

/** Collapse whitespace and trim to the stored length. */
export function cleanWish(title: string): string {
  return String(title ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_WISH)
    .trim();
}
