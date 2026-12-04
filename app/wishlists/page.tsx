import type { Metadata } from "next";
import { pageMeta } from "@/lib/archive-meta";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { createClient } from "@/lib/supabase/server";
import { isWishType, WISH_STATUS_LABEL, WISH_TYPE, WISH_TYPES, type WishStatus, type WishType } from "@/lib/wishlist";
import { AddWish, VoteButton, WishControls } from "./WishTools";

/**
 * Fan wishlist (E8-02): wishes fans add here, ranked by upvotes, then who
 * the Inforoo boards begged for, from v_artist_demand.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Who fans want at Newport Folk Festival",
  description:
    "Fans' wishes for Newport Folk, ranked by votes: comebacks, first-timers, sit-ins and tributes, plus who the Inforoo boards asked for.",
  path: "/wishlists"
});

type DemandRow = {
  artist_id: string;
  artist_name: string;
  festival_year: number;
  demand_count: number;
};

type WishRow = {
  id: string;
  title: string;
  wish_type: WishType;
  wishlist_status: WishStatus | null;
  vote_score: number;
  author_id: string | null;
  artists: { name: string; slug: string } | null;
};

const MAX_WISHES = 200;

export default async function WishlistsIndexPage({ searchParams }: { searchParams: { type?: string } }) {
  const supabase = createClient();
  const filter = isWishType(searchParams.type) ? searchParams.type : null;

  const {
    data: { user }
  } = await supabase.auth.getUser();
  let wishQuery = supabase
    .from("topics")
    .select("id, title, wish_type, wishlist_status, vote_score, author_id, artists(name, slug)")
    .eq("kind", "wishlist")
    .eq("status", "visible")
    .order("vote_score", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(MAX_WISHES);
  if (filter) wishQuery = wishQuery.eq("wish_type", filter);
  const [{ data: wishData, error: wishError }, { data: profile }] = await Promise.all([
    wishQuery.returns<WishRow[]>(),
    user ? supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null })
  ]);
  const wishes = wishData ?? [];
  const isModerator = profile?.role === "moderator" || profile?.role === "admin";
  const voted = new Set<string>();
  if (user && wishes.length) {
    const { data: mine } = await supabase
      .from("votes")
      .select("entity_id")
      .eq("entity_table", "topics")
      .eq("user_id", user.id)
      .in("entity_id", wishes.map((w) => w.id));
    for (const v of mine ?? []) voted.add(v.entity_id);
  }

  const { data, error } = await supabase
    .from("v_artist_demand")
    .select("artist_id, artist_name, festival_year, demand_count")
    .returns<DemandRow[]>();

  const rows = data ?? [];

  // Aggregate demand per artist across all years.
  const agg = new Map<string, { name: string; total: number; years: Set<number> }>();
  for (const r of rows) {
    const e = agg.get(r.artist_id);
    if (e) {
      e.total += r.demand_count;
      e.years.add(r.festival_year);
    } else {
      agg.set(r.artist_id, { name: r.artist_name, total: r.demand_count, years: new Set([r.festival_year]) });
    }
  }

  // Slugs live on the artists table, not the view — resolve them for linking.
  const ids = [...agg.keys()];
  const slugById = new Map<string, string>();
  if (ids.length) {
    const { data: artists } = await supabase
      .from("artists")
      .select("id, slug")
      .in("id", ids)
      .returns<{ id: string; slug: string }[]>();
    for (const a of artists ?? []) slugById.set(a.id, a.slug);
  }

  const ranked = [...agg.entries()]
    .map(([id, v]) => ({ id, slug: slugById.get(id), ...v }))
    .filter((r) => r.slug)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const totalRequests = rows.reduce((n, r) => n + r.demand_count, 0);

  return (
    <PressShell current="/wishlists" decade={2000} narrow>
      <h1>The fan wishlist</h1>
      <p className="lede mt-5">
        Who should play Newport next? Add a wish or vote for someone else&apos;s. One vote per fan per wish.
      </p>
      <p className="flag mt-4">
        These are fans&apos; hopes, not news or rumors. This site isn&apos;t affiliated with Newport Festivals
        Foundation and knows nothing the public doesn&apos;t. For an evidence-based guess, see{" "}
        <Link href="/oracle" className="font-bold underline">
          the Oracle
        </Link>
        .
      </p>

      <div className="mt-6">
        {user ? (
          <AddWish initialType={filter ?? "come_back"} />
        ) : (
          <p className="bg-white p-4">
            <Link href="/login?next=/wishlists" className="font-bold underline">
              Sign in
            </Link>{" "}
            to add a wish or vote.
          </p>
        )}
      </div>

      <nav aria-label="Filter wishes" className="mt-6 flex flex-wrap gap-2">
        <Link href="/wishlists" className="chip" data-on={!filter} scroll={false}>
          All
        </Link>
        {WISH_TYPES.map((t) => (
          <Link key={t} href={`/wishlists?type=${t}`} className="chip" data-on={filter === t} scroll={false}>
            {WISH_TYPE[t].label}
          </Link>
        ))}
      </nav>

      {wishError ? <p className="flag flag-error mt-4">{wishError.message}</p> : null}
      {wishes.length ? (
        <ol className="wishes">
          {wishes.map((w) => {
            const status = w.wishlist_status ?? "still_dreaming";
            return (
              <li key={w.id}>
                <div className="min-w-0">
                  {w.artists ? (
                    <Link href={`/artist/${w.artists.slug}`} className="wish">
                      {w.title}
                    </Link>
                  ) : (
                    <span className="wish">{w.title}</span>
                  )}
                  <p className="mt-1 flex flex-wrap gap-2 text-sm">
                    <span className="liner">{WISH_TYPE[w.wish_type]?.label ?? "Wish"}</span>
                    {status !== "still_dreaming" ? (
                      <span className={status === "happened" ? "tag tag-ink" : "tag"}>{WISH_STATUS_LABEL[status]}</span>
                    ) : null}
                  </p>
                  <WishControls
                    wishId={w.id}
                    status={status}
                    isModerator={isModerator}
                    isAuthor={Boolean(user && w.author_id === user.id)}
                  />
                </div>
                <VoteButton wishId={w.id} score={w.vote_score} voted={voted.has(w.id)} signedIn={Boolean(user)} />
              </li>
            );
          })}
        </ol>
      ) : !wishError ? (
        <p className="mt-4 text-note">
          {filter ? `No ${WISH_TYPE[filter].label.toLowerCase()} wishes yet.` : "No wishes yet."}{" "}
          {user ? "Add the first one." : ""}
        </p>
      ) : null}

      <h2 className="mt-14">Who the boards begged for</h2>
      <p className="mt-3">
        {ranked.length} artists and {totalRequests.toLocaleString()} requests from the Inforoo boards. Think one of them
        is coming?{" "}
        <Link href="/bingo" className="text-link">
          Put them on your bingo card
        </Link>
        .
      </p>

      {error ? <p className="flag flag-error mt-6">{error.message}</p> : null}

      <ol className="ranks">
        {ranked.map((r) => {
          const years = [...r.years].sort((a, b) => b - a);
          return (
            <li key={r.id}>
              <Link href={`/artist/${r.slug}`}>{r.name}</Link>
              <span className="liner text-sm">
                {r.total} {r.total === 1 ? "request" : "requests"},{" "}
                {years.length === 1 ? years[0] : `${years[years.length - 1]}–${years[0]}`}
              </span>
              <span className="bar" style={{ width: `${(r.total / ranked[0].total) * 100}%` }} aria-hidden="true" />
            </li>
          );
        })}
      </ol>

      {ranked.length === 0 && !error ? <p className="mt-6">No fan requests recorded yet.</p> : null}

      <p className="liner note mt-10 text-sm">Requests come from Newport Folk threads on the Inforoo forums.</p>
    </PressShell>
  );
}
