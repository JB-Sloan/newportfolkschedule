# The Oracle — data for the landing page

What the site reads to show the 2027 prediction board, why each artist sits
where they do, and who has been ruled out. Model design and weights:
[05-prediction-model.md](05-prediction-model.md). Schema: migrations
`0024_oracle_scoring.sql` (tables, functions, views) and
`0025_seed_oracle_evidence.sql` (first researched data).

Everything below is **public-read** (anon key is fine) and read-only for the
site. Writes happen only through moderators (three tables, at
`/moderate/oracle`), the daily news scan (`docs/08-news-scan.md`) and the
weekly job.

**On the site:** `/oracle` (the board, first nav item), `/oracle/[slug]`
(one artist's explanation), `/news` (curated feed), and the landing page's
`OracleTeaser`. Reads go through `lib/oracle.ts`, which uses a cookie-less
client so the landing page can stay static (ISR, hourly).

## Freshness

- `public.run_oracle_weekly()` runs every **Monday 09:07 UTC** (pg_cron job
  `oracle-weekly-snapshot`): it writes a feature snapshot for the target
  edition, then scores it into `predictions`. Re-running on the same day
  replaces that day's snapshot and scores.
- The ruled-out register is read **live** by the board (`is_ruled_out`), so
  a ruling entered on a Tuesday hides the artist from the projected lineup
  immediately; their rank and score catch up at the next weekly run.
- Researched evidence (`oracle_evidence`) only reaches scores at the next run.
  An admin can force one from the SQL editor: `select public.run_oracle_weekly();`

## Views

All five are `security_invoker` views over public-read tables. They always
point at the edition being predicted (`public.oracle_target_edition()`, now
2027) and the newest scoring run.

### `v_oracle_board` — one row per scored artist

| Column | Meaning |
|---|---|
| `rank` | Competition rank (ties share a rank). Ruled-out artists rank after everyone else. |
| `tier` | `lock` · `likely` · `longshot` · `dark_horse` · `ruled_out` · `null` (unranked tail) |
| `score` | Sum of the feature contributions. Arguable units, not a probability. |
| `probability` | Always `null` until the model is calibrated (two cycles of outcomes). Do not show percentages. |
| `summary` | The three biggest reasons, pre-joined with ` · `. Good for a card subtitle. |
| `breakdown` | JSON array: every feature's contribution (shape below). |
| `artist_id`, `artist_name`, `artist_slug`, `image_url`, `is_newport_alum` | Join-free artist info. Link to `/artist/{artist_slug}`. |
| `is_announced` | Already on a 2027 announcement wave (`lineup_announcements`). |
| `is_ruled_out`, `ruled_out_reason`, `ruled_out_label`, `ruled_out_detail` | Live from the register (see above). Prefer `is_ruled_out` over `tier = 'ruled_out'`. False when the artist is confirmed (a confirmation beats a ruling); `ruled_out_*` still show the stale ruling for moderators. |
| `is_newcomer`, `pool_rank` | First-timer (no Newport history, own or via a band member) vs returning, and rank within that pool (`0028`). |
| `is_confirmed`, `confirmation_detail`, `confirmation_source_url` | Live: announced in a wave, or a sourced statement in `oracle_confirmations`. Confirmed = tier `lock`. |
| `edition_year`, `as_of`, `model_version`, `scored_at` | Which run this is. Show "as of {as_of}" on the page. |

Typical reads:

```ts
// The projected lineup
supabase.from("v_oracle_board")
  .select("rank,tier,score,summary,artist_name,artist_slug,is_announced")
  .eq("is_ruled_out", false).not("tier", "is", null)
  .order("rank").limit(150);
```

### `v_oracle_contributions` — the "why" table

One row per (artist, feature) on the current board — the `breakdown` array
flattened. Columns: `artist_id`, `artist_name`, `artist_slug`, `rank`, `tier`,
`feature_key`, `feature_name`, `weight`, `direction`, `value`, `contribution`,
`explanation`, `basis`, `sources`, plus `edition_year`, `as_of`,
`model_version`.

Use it for a per-artist explanation (`.eq("artist_slug", slug)
.order("contribution", { ascending: false })`) or for "everyone with a new
album" (`.eq("feature_key", "F04_album_cycle")`).

### `v_oracle_ruled_out` — the ruled-out list

Active rulings that apply to the target edition (edition-specific ones plus
permanent ones). Columns: `id`, `artist_id`, `artist_name`, `artist_slug`,
`reason` (`tour_conflict` · `deceased` · `retired` · `disbanded` · `hiatus` ·
`other`), `reason_label` (display text), `detail` (one public sentence),
`conflict_date`, `conflict_place`, `source_url`, `source_title`, `checked_on`,
`edition_year` (null when permanent), `is_permanent`, `created_at`.

Every row has a source link and the date a moderator checked it. Show both.
Consider listing tour conflicts first; they're the news. Deaths are permanent
records and could sit lower or behind a disclosure.

### `v_oracle_appearances` — Newport history as the model counts it (`0031`)

`artist_id`, `edition_year`, `role`, `event_kind`, `basis`. `basis` is
`performance` (a confirmed performance row), `set billing` (a set billed to
the artist with no performance row) or `name match` (an unlinked set whose
billed name, or its lead act, equals the artist's name exactly after
normalization, e.g. "Kurt Vile and the Violators" → Kurt Vile). F01, F21,
member credit, first-timer status and the first-timer share all read this.

### `v_oracle_confirmed` — the locks

One row per confirmed artist for the target edition: `artist_id`,
`artist_name`, `artist_slug`, `kind` (`announced` from a wave, or `statement`
from `oracle_confirmations`), `detail`, `source_url`, `source_title`,
`confirmed_on`. Announcements win over statements for the same artist.

### `v_oracle_meta` — slot arithmetic

One row: `edition_year`, `as_of`, `newcomer_share` (median first-timer
share of the last ten editions' billed acts, e.g. 0.608), `likely_slots`
(60), `newcomer_slots`, `returning_slots`, `newcomers_likely`,
`returning_likely`, `newcomers_confirmed`, `returning_confirmed`,
`newcomers_tracked`. Use it to say "Newport books about 60% first-timers:
36 slots, 0 projected so far".

### `v_oracle_festivals` — measured festival crossover (`0030`)

One row per festival measured against Newport's archive: `festival`,
`name`, `timing` (relative to Newport weekend), `years`, `sample_n` (act-
years with Newport history), `base_rate` (those acts' Newport rate in a
typical year), `p_same` and `p_next` (rate in the festival's year and the
next), `lift_same` and `lift_next`, `strength_same` and `strength_next` (the
F13 strength the model uses), `examples`, `source_urls`, `method`. As of
2026-12-01: FloydFest ×3.9 (same weekend, n=23), Hinterland ×2.1, Pickathon
×2.0, Green River ×1.6. All positive, and stronger the closer the festival
is to Newport weekend.

### `v_oracle_features` — the weights panel

All 25 features: `feature_key`, `name`, `description`, `weight`, `direction`,
`signed_weight` (negative for penalties), `is_manual`, `is_active`,
`data_source`, `artists_with_signal` (artists with a non-zero value in the
latest snapshot), `is_live`, `as_of`. Show unlit features honestly as "not yet
calculated". That is the transparency the doc promises.

## How a score is explained

For every artist and feature in the snapshot:

```
contribution = weight × value × (direction = 'negative' ? -1 : 1)
score        = Σ contribution
```

`value` is a 0–1 magnitude stored in `artist_feature_snapshots.normalized`.
The breakdown freezes the weight that was used, so a later weight change never
silently rewrites an old explanation. Each `breakdown` element:

```json
{
  "feature": "F04_album_cycle",
  "name": "Album Cycle Position",
  "weight": 8,
  "direction": "positive",
  "value": 0.5,
  "contribution": 4.0,
  "explanation": "Album \"Hope is the Thing with Feathers\" out Sep 18, 2026 (10 months before the festival: half)",
  "basis": "Researched evidence: release dates",
  "sources": [{ "url": "https://…", "title": "…", "observed_on": "2026-09-18", "checked_on": "2026-11-29", "strength": 0.5, "explanation": "…" }],
  "raw": { "items": 1, "sources": [ … ] }
}
```

`sources` is present for researched features (F02, F04, F13, F24, …) and for
F03 rulings, and null for features computed from the archive (F01, F06, F20,
F21). For those, `basis` names the data and `raw` carries the inputs
(appearance count, last year, sit-in degree, request count…). Elements are
sorted by absolute contribution, largest first.

A simple rendering: a horizontal bar per feature, positive to the right and
penalties to the left, the explanation beneath, and a link wherever `sources`
exists.

## Tiers (model `oracle-0.1`)

| Tier | Rule |
|---|---|
| `lock` | **Confirmed**: announced in a wave (`lineup_announcements`) or a sourced public statement that they'll play (`oracle_confirmations`). The model never makes a lock on its own (owner's rule, 2026-11-29). |
| `likely` | Two pools (`0028`). The 60 projected slots split by the archive's first-timer share (about 60%): **returning** artists fill theirs by score; **first-timers** need real 2027 evidence (F02 free-night routing, F25 programmer signal, or two signals including a current-cycle one). Each pool's slots shrink as its artists are confirmed. |
| `longshot` | Returning: pool rank up to 60. First-timers: any current-cycle signal (F02, F04, F13, F25). |
| `dark_horse` | Returning: pool rank up to 150. First-timers: any other positive signal. |
| `ruled_out` | On the register (F03) and not confirmed. Ranked last. |
| `null` | The unranked tail, or score ≤ 0. Don't publish. |

Board `rank` orders by tier (lock, likely, longshot, dark horse, unranked,
ruled out), then score. F01 gives a band half credit for each edition in
which a current member (`artist_memberships`, cited) played their own billed
set and the band did not. F26 (−5) marks artists retired from touring: a
penalty, not a ruling.

## Caveats the page should carry

- **Ranks and tiers, not odds.** `probability` stays null until calibrated.
- **Coverage is partial.** Researched features exist only where someone
  found a citable source. An artist with no album row may have a record out
  that we haven't logged. A missing feature means "not researched", not
  "no". As of 2026-11-29 eight features are live: F01, F03, F04, F06, F13,
  F20, F21, F24.
- **Fan demand is thin.** F20 uses forum requests until locked bingo cards
  (≥ 5) exist; bingo picks then join automatically.

## Writing (moderators, at `/moderate/oracle`)

RLS: anyone can `select`. Only `is_moderator()` (moderator or admin) can
insert, update or delete. `created_by` fills itself from `auth.uid()`.

**`oracle_ruled_out`**: `artist_id`, `edition_id` (null = permanent),
`reason`, `detail` (≤ 500 chars, public), `conflict_date` + `conflict_place`
(tour conflicts; date required), `source_url` (required, http/https),
`source_title`, `checked_on` (defaults to today). Constraints: a tour conflict
needs an edition and a date; a death must be permanent. Never delete a ruling.
Set `withdrawn_at` + `withdrawn_note` instead (date cancelled, reunion
announced), so post-mortems can see it.

Policy for tour conflicts: rule an artist out only when the booking makes
the whole weekend impractical (all three days elsewhere, or overseas). One
domestic date, such as a Saturday opening slot, is not a ruling.

**`oracle_confirmations`** (`0026`): `artist_id`, `edition_id` (defaults to
the target), `detail` (≤ 500 chars, public), `statement_date`, `source_url`
(required), `source_title`, `checked_on`. Withdraw with `withdrawn_at` +
`withdrawn_note`. Only for the artist's own words or Newport's official
channels. Wave announcements need no row: they lock automatically.

**`oracle_evidence`**: `artist_id`, `feature_key` (any non-computed feature;
F01/F03/F06/F20/F21 are rejected), `strength` (0–1), `explanation` (≤ 300
chars, public), `observed_on` (date of the fact), `source_url` (required),
`source_title`, `checked_on` (the point-in-time as-of: a snapshot ignores
evidence checked after its date), `edition_id` (defaults to the target).
Retract with `retracted_at` + `retracted_note`. Several items for one artist
and feature combine with the correlated-evidence rule from `lib/surprise.ts`:
`1 − (1 − s_max) × Π(1 − 0.2·s_other)`.

Strength conventions used so far are listed in the header of
`0025_seed_oracle_evidence.sql` (F04: album 0–9 months before = 1.0, 9–12
months = 0.5, live album half, EP 0.6 of that; F13: same-summer booking at a
related festival = 1.0).

## Types

After these migrations are on production, regenerate
`lib/supabase/database.types.ts` so `supabase.from("v_oracle_board")` type-checks.
