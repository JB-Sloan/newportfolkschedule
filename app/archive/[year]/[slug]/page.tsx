import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { decadeOf, PressShell } from "@/components/PressShell";
import { formatDate, getSetMeta, nameList, pageMeta, stagePhrase } from "@/lib/archive-meta";
import { createClient } from "@/lib/supabase/server";
import { AddSongForm } from "./AddSongForm";
import { AddSitInForm } from "./AddSitInForm";
import { PerformanceVote } from "./PerformanceVote";
import { ReportButton } from "./ReportButton";

// Guest roles the vote trigger can promote (everything but billed / band member).
const VOTABLE = (role: string) => role !== "billed" && role !== "band_member";

/**
 * Set page (E2-09): one billed set — its performers (billed, band members,
 * sit-ins), stage/time, and kind. Setlist, media, and reviews attach here next.
 */
export const dynamic = "force-dynamic";

const TIME = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York"
});
const DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "America/New_York"
});

const ROLE_LABEL: Record<string, string> = {
  billed: "Billed",
  band_member: "Band",
  sit_in: "Sit-in",
  guest_vocal: "Guest vocal",
  host: "Host",
  curator: "Curator",
  surprise_guest: "Surprise guest"
};

type Performer = {
  id: string;
  role: string;
  instruments: string[] | null;
  status: string;
  confirm_count: number;
  dispute_count: number;
  artists: { name: string; slug: string; artist_type: string } | null;
};
type SetlistEntry = {
  id: string;
  position: number;
  raw_title: string;
  is_cover: boolean;
  is_encore: boolean;
  songs: { title: string; slug: string } | null;
};
type SourceRow = { kind: string; url: string | null; author_handle: string | null };

const SOURCE_LABEL: Record<string, string> = {
  inforoo: "Inforoo",
  reddit: "Reddit",
  setlistfm: "setlist.fm",
  press: "Press",
  youtube: "YouTube",
  instagram: "Instagram"
};
type SetRow = {
  id: string;
  billed_name: string;
  set_kind: string;
  is_surprise: boolean;
  scheduled_start: string | null;
  scheduled_end: string | null;
  description: string | null;
  stages: { name: string } | null;
  events: { kind: string; date: string; name: string | null } | null;
  performances: Performer[];
  setlist_entries: SetlistEntry[];
};

export async function generateMetadata({ params }: { params: { year: string; slug: string } }): Promise<Metadata> {
  const s = await getSetMeta(Number(params.year), params.slug);
  if (!s) return { title: "Set not found", robots: { index: false } };
  const where = s.stage ? ` on ${stagePhrase(s.stage)}` : "";
  const when = s.date ? `, ${formatDate(s.date)}` : "";
  const songs = s.songs ? ` Setlist: ${s.songs} ${s.songs === 1 ? "song" : "songs"}.` : "";
  const guests = s.guests.length ? ` Joined by ${nameList(s.guests, 4)}.` : "";
  return pageMeta({
    title: `${s.name} at Newport Folk ${s.year}`,
    description: `${s.name} ${s.isSurprise ? "turned up at" : "played"} Newport Folk Festival ${s.year}${where}${when}.${songs}${guests} From the fan-kept archive.`,
    path: `/archive/${s.year}/${params.slug}`,
    ownImage: true
  });
}

export default async function SetPage({ params }: { params: { year: string; slug: string } }) {
  const year = Number(params.year);
  if (!Number.isInteger(year)) notFound();

  const supabase = createClient();
  const { data: edition } = await supabase.from("editions").select("id, year").eq("year", year).maybeSingle();
  if (!edition) notFound();

  const { data: set } = await supabase
    .from("sets")
    .select(
      "id, billed_name, set_kind, is_surprise, scheduled_start, scheduled_end, description, stages(name), events!inner(kind, date, name, edition_id), performances(id, role, instruments, status, confirm_count, dispute_count, artists(name, slug, artist_type)), setlist_entries(id, position, raw_title, is_cover, is_encore, songs(title, slug))"
    )
    .eq("events.edition_id", edition.id)
    .eq("slug", params.slug)
    .limit(1)
    .maybeSingle<SetRow>();

  if (!set) notFound();

  const {
    data: { user }
  } = await supabase.auth.getUser();

  const order = ["billed", "host", "curator", "band_member", "guest_vocal", "sit_in", "surprise_guest"];
  const performers = [...(set.performances ?? [])].sort(
    (a, b) => order.indexOf(a.role) - order.indexOf(b.role)
  );
  const setlist = [...(set.setlist_entries ?? [])].sort((a, b) => a.position - b.position);

  // The current user's existing confirm/dispute votes on this set's guests.
  const myVotes = new Map<string, number>();
  if (user) {
    const votableIds = performers.filter((p) => VOTABLE(p.role)).map((p) => p.id);
    if (votableIds.length) {
      const { data: votes } = await supabase
        .from("performance_votes")
        .select("performance_id, vote")
        .eq("user_id", user.id)
        .in("performance_id", votableIds)
        .returns<{ performance_id: string; vote: number }[]>();
      for (const v of votes ?? []) myVotes.set(v.performance_id, v.vote);
    }
  }

  // Sources cited for this set's guest performances + setlist (community provenance).
  const entityIds = [...performers.map((p) => p.id), ...setlist.map((e) => e.id)];
  let sources: SourceRow[] = [];
  if (entityIds.length) {
    const { data: cites } = await supabase
      .from("citations")
      .select("sources(kind, url, author_handle)")
      .in("entity_id", entityIds)
      .returns<{ sources: SourceRow | null }[]>();
    const byUrl = new Map<string, SourceRow>();
    for (const c of cites ?? []) if (c.sources?.url && !byUrl.has(c.sources.url)) byUrl.set(c.sources.url, c.sources);
    sources = [...byUrl.values()];
  }

  return (
    <PressShell current="/archive" decade={decadeOf(year)} narrow>
      <Link href={`/archive/${year}`} className="back">
        Newport Folk {year}
      </Link>
      <h1 className="[overflow-wrap:anywhere]">{set.billed_name}</h1>
      <p className="details">
        {[
          set.events?.date ? DAY.format(new Date(`${set.events.date}T12:00:00-04:00`)) : String(year),
          set.scheduled_start
            ? `${TIME.format(new Date(set.scheduled_start))}${set.scheduled_end ? `–${TIME.format(new Date(set.scheduled_end))}` : ""}`
            : "",
          set.stages?.name ?? "",
          set.set_kind !== "standard" ? set.set_kind : "",
          set.events?.kind === "aftershow" ? "aftershow" : ""
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
      {set.description ? <p className="lede mt-5">{set.description}</p> : null}

      <section className="notes mt-10">
        <h2>Who played</h2>
        {performers.length ? (
          <ul className="credits">
            {performers.map((p, i) => (
              <li key={i}>
                <span className="liner note text-sm">{ROLE_LABEL[p.role] ?? p.role}</span>
                <span className="who">
                  {p.artists?.slug ? (
                    <Link href={`/artist/${p.artists.slug}`} className="text-link">
                      {p.artists.name}
                    </Link>
                  ) : (
                    <span className="font-bold">{set.billed_name}</span>
                  )}
                  {p.instruments?.length ? <span className="liner text-sm">{p.instruments.join(", ")}</span> : null}
                  {p.status && p.status !== "confirmed" ? (
                    <span className="tag">{p.status}</span>
                  ) : p.status === "confirmed" && VOTABLE(p.role) ? (
                    <span className="tag tag-ink">confirmed</span>
                  ) : null}
                  {VOTABLE(p.role) ? (
                    <span className="ml-auto flex flex-wrap items-center gap-2">
                      <PerformanceVote
                        performanceId={p.id}
                        year={year}
                        setSlug={params.slug}
                        confirmCount={p.confirm_count}
                        disputeCount={p.dispute_count}
                        myVote={myVotes.get(p.id) ?? 0}
                        signedIn={!!user}
                      />
                      {user ? <ReportButton performanceId={p.id} year={year} setSlug={params.slug} /> : null}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3">No performers on record yet beyond the billing.</p>
        )}
        {user ? <AddSitInForm setId={set.id} year={year} setSlug={params.slug} /> : null}
      </section>

      <section className="notes mt-4">
        <h2>Setlist</h2>
        {setlist.length ? (
          <>
            <ol className="liner space-y-1">
              {setlist.map((e, i) => (
                <li key={i} className="grid grid-cols-[2.5rem_minmax(0,1fr)]">
                  <span className="note tabular-nums">{i + 1}.</span>
                  <span>
                    {e.songs?.title ?? e.raw_title}
                    {e.is_cover || e.is_encore ? (
                      <span className="note"> ({[e.is_cover ? "cover" : "", e.is_encore ? "encore" : ""].filter(Boolean).join(", ")})</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
            <p className="note mt-4 text-sm">Reported by fans. Order is approximate.</p>
          </>
        ) : (
          <p className="mt-3">No setlist yet. Know what they played?</p>
        )}
        {user ? (
          <AddSongForm setId={set.id} year={year} setSlug={params.slug} />
        ) : (
          <p className="mt-4">
            <Link href={`/login?next=/archive/${year}/${params.slug}`} className="text-link">
              Sign in
            </Link>{" "}
            to add songs and guests.
          </p>
        )}
      </section>

      {sources.length ? (
        <section className="mt-10">
          <h2>Sources</h2>
          <ul className="liner mt-3 space-y-1">
            {sources.map((s, i) => (
              <li key={i}>
                <a href={s.url ?? "#"} target="_blank" rel="noreferrer" className="underline">
                  {SOURCE_LABEL[s.kind] ?? s.kind}
                  {s.author_handle ? `, ${s.author_handle}` : ""}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PressShell>
  );
}
