import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { PressShell } from "@/components/PressShell";
import { pageMeta } from "@/lib/archive-meta";
import { OracleWhy } from "@/components/OracleWhy";
import { mergedSlug } from "@/lib/supabase/merges";
import { createPublicClient, formatDay, getArtistOracle, TIER_LABEL } from "@/lib/oracle";

export const dynamic = "force-dynamic";

type Props = { params: { slug: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const row = await getArtistOracle(createPublicClient(), params.slug).catch(() => null);
  return pageMeta({
    title: row ? `${row.artist_name}: Newport Folk 2027 odds explained` : "The Oracle: Newport Folk 2027",
    description: row?.summary ?? "Why the Oracle ranks this artist where it does for Newport Folk 2027.",
    path: `/oracle/${params.slug}`
  });
}

export default async function OracleArtistPage({ params }: Props) {
  const supabase = createPublicClient();
  const row = await getArtistOracle(supabase, params.slug);

  if (!row) {
    const { data: artist } = await supabase.from("artists").select("name, slug").eq("slug", params.slug).maybeSingle();
    if (!artist) {
      const moved = await mergedSlug(supabase, params.slug);
      if (moved) permanentRedirect(`/oracle/${moved}`);
      notFound();
    }
    return (
      <PressShell current="/oracle" decade={2020} narrow>
        <Link href="/oracle" className="back">
          ← The Oracle
        </Link>
        <h1>{artist.name}</h1>
        <p className="lede mt-5">
          Not on the 2027 board yet: no Newport history, fan requests or researched signal so far.
        </p>
        <p className="mt-4">
          <Link href={`/artist/${artist.slug}`} className="text-link">
            Archive page
          </Link>
        </p>
      </PressShell>
    );
  }

  const tier = row.tier ? TIER_LABEL[row.tier] : "Unranked";

  return (
    <PressShell current="/oracle" decade={2020} narrow>
      <Link href="/oracle" className="back">
        ← The Oracle
      </Link>
      <h1>{row.artist_name}</h1>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className={row.tier === "lock" || row.tier === "likely" ? "tag tag-ink" : "tag"}>{tier}</span>
        {row.is_newcomer ? <span className="tag">First-timer</span> : null}
        <span className="liner">
          #{row.rank} for 2027 · score {row.score.toFixed(1)} · as of {formatDay(row.as_of)}
        </span>
      </p>

      {row.is_confirmed ? (
        <p className="flag flag-ink mt-6">
          Confirmed: {row.confirmation_detail}
          {row.confirmation_source_url ? (
            <>
              {" "}
              <a href={row.confirmation_source_url} className="underline" rel="noopener noreferrer" target="_blank">
                source
              </a>
            </>
          ) : null}
        </p>
      ) : row.is_ruled_out ? (
        <p className="flag mt-6">
          {row.ruled_out_label ?? "Ruled out"} for 2027. See the reason and source below.
        </p>
      ) : null}

      <h2 className="mt-10">Why this rank</h2>
      <OracleWhy breakdown={row.breakdown ?? []} score={row.score} />

      <p className="mt-10 text-sm note">
        Signals nobody has researched yet count as zero.{" "}
        <Link href="/oracle#how" className="underline">
          How the Oracle works
        </Link>{" "}
        ·{" "}
        <Link href={`/artist/${row.artist_slug}`} className="underline">
          Archive page
        </Link>
      </p>
    </PressShell>
  );
}
