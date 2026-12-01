import type { Metadata } from "next";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { pageMeta } from "@/lib/archive-meta";
import { createPublicClient, formatDay, getNews, NEWS_KIND_LABEL, type NewsRow } from "@/lib/oracle";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({
  title: "News for Newport Folk 2027",
  description:
    "Curated news that bears on who plays Newport Folk 2027: tour dates, new records, festival bookings and announcements.",
  path: "/news"
});

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export default async function NewsPage() {
  let items: NewsRow[] = [];
  let error: string | null = null;
  try {
    items = await getNews(createPublicClient());
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <PressShell current="/news" decade={2020} narrow>
      <h1>News for 2027</h1>
      <p className="lede mt-5">
        Only news that bears on who plays Newport 2027: tour dates around festival weekend, new records, bookings
        at related festivals, and anything Newport says itself. Each item is checked against its source before it
        goes up, and anything that moves{" "}
        <Link href="/oracle" className="text-link">
          the Oracle
        </Link>{" "}
        says so.
      </p>

      {error ? <p className="flag flag-error mt-6">{error}</p> : null}

      {items.length === 0 && !error ? (
        <p className="flag mt-8">
          Nothing yet. The daily scan has just started; quiet days are normal, and nothing is posted to fill space.
        </p>
      ) : null}

      <ol className="news mt-8">
        {items.map((n) => {
          const host = hostOf(n.url);
          return (
            <li key={n.id}>
              <p className="liner text-sm">
                {formatDay(n.published_at)} · <span className="tag">{NEWS_KIND_LABEL[n.kind] ?? "News"}</span>
                {n.artist ? (
                  <>
                    {" "}
                    ·{" "}
                    <Link href={`/oracle/${n.artist.slug}`} className="underline">
                      {n.artist.name}
                    </Link>
                  </>
                ) : null}
              </p>
              <h3 className="mt-1">
                {n.url ? (
                  <a href={n.url} rel="noopener noreferrer" target="_blank" className="hover:underline">
                    {n.title}
                  </a>
                ) : (
                  n.title
                )}
              </h3>
              {n.summary ? <p className="mt-1">{n.summary}</p> : null}
              {host ? <p className="liner text-sm note">{n.source?.title ?? host}</p> : null}
            </li>
          );
        })}
      </ol>
    </PressShell>
  );
}
