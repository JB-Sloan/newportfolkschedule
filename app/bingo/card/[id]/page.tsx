import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PressShell } from "@/components/PressShell";
import { CARD_SIZE, fitName, FREE_POSITION, isUuid } from "@/lib/bingo";
import { createClient } from "@/lib/supabase/server";

/** A locked bingo card. RLS limits private cards to their owner and moderators. */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Newport Bingo card", robots: { index: false } };

type Square = {
  position: number;
  is_free: boolean;
  is_hit: boolean;
  artists: { name: string; slug: string } | null;
};
type Card = {
  id: string;
  user_id: string;
  title: string | null;
  is_public: boolean;
  locked_at: string | null;
  editions: { year: number } | null;
  bingo_squares: Square[];
};

export default async function BingoCardPage({ params }: { params: { id: string } }) {
  if (!isUuid(params.id)) notFound();
  const supabase = createClient();

  const [{ data: card, error }, { data: auth }] = await Promise.all([
    supabase
      .from("bingo_cards")
      .select(
        "id, user_id, title, is_public, locked_at, editions!bingo_cards_edition_id_fkey(year), bingo_squares(position, is_free, is_hit, artists(name, slug))"
      )
      .eq("id", params.id)
      .maybeSingle()
      .returns<Card | null>(),
    supabase.auth.getUser()
  ]);
  if (error) throw new Error(error.message);
  if (!card || !card.locked_at) notFound();

  const mine = auth.user?.id === card.user_id;
  const year = card.editions?.year;
  const squares: (Square | undefined)[] = Array.from({ length: CARD_SIZE }, (_, i) =>
    card.bingo_squares.find((s) => s.position === i)
  );
  const lockedOn = new Date(card.locked_at).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/New_York"
  });

  return (
    <PressShell current="/bingo">
      <div className="mx-auto max-w-3xl">
        <h1 className="[overflow-wrap:anywhere]">{card.title ?? `A ${year ?? ""} bingo card`}</h1>
        <p className="liner mt-4">
          {year ? `Newport Folk ${year}. ` : ""}Locked {lockedOn}.
        </p>
        {mine ? (
          <p className="flag flag-ink mt-5">
            Your card is locked in.{" "}
            {card.is_public ? "Copy this page's link to share it." : "It's private, so only you and moderators can see it."}
          </p>
        ) : null}

        <ol aria-label="Bingo card" className="board mt-8">
          {squares.map((s, i) => (
            <li key={i} className={i === FREE_POSITION ? "cell cell-free" : "cell"} data-filled={i !== FREE_POSITION} data-hit={Boolean(s?.is_hit)}>
              {i === FREE_POSITION ? (
                <span className="label">
                  <span>Free</span>
                  <span aria-hidden="true">{year}</span>
                </span>
              ) : s?.artists ? (
                <Link href={`/artist/${s.artists.slug}`} title={s.artists.name} className="fit no-underline hover:underline" style={fitName(s.artists.name)}>
                  <span>
                    {s.artists.name}
                    {s.is_hit ? <span className="sr-only"> (announced)</span> : null}
                  </span>
                </Link>
              ) : null}
            </li>
          ))}
        </ol>

        {!mine ? (
          <p className="mt-8">
            <Link href="/bingo" className="btn">
              Make your own card
            </Link>
          </p>
        ) : null}
      </div>
    </PressShell>
  );
}
