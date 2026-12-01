import { PressShell } from "@/components/PressShell";
import { FolkPlannerApp } from "@/components/FolkPlannerApp";
import { FestivalCalendar } from "@/components/FestivalCalendar";
import { OracleTeaser } from "@/components/OracleTeaser";
import { getScheduleHydrationData } from "@/lib/data";
import { createPublicClient, getBoard, getMeta, getRuledOut, type BoardRow, type OracleMeta, type RuledOut } from "@/lib/oracle";
import { buildFestivalJsonLd, buildSiteJsonLd } from "@/lib/seo";

// Static for offline use, refreshed hourly so the Oracle slot stays current.
export const revalidate = 3600;

type OracleSlot = { top: BoardRow[]; watch: BoardRow[]; ruled: RuledOut[]; meta: OracleMeta | null };

async function loadOracle(): Promise<OracleSlot> {
  try {
    const supabase = createPublicClient();
    const [top, outside, ruled, meta] = await Promise.all([
      getBoard(supabase, { tiers: ["lock", "likely"], limit: 40 }),
      // First-timers sit below "likely" until real evidence arrives, so look further down the board.
      getBoard(supabase, { tiers: ["longshot", "dark_horse"] }),
      getRuledOut(supabase),
      getMeta(supabase)
    ]);
    const watch = [...top, ...outside]
      .filter((r) => r.is_newcomer && !r.is_ruled_out && !r.is_confirmed)
      .sort((a, b) => (a.pool_rank ?? 1e9) - (b.pool_rank ?? 1e9) || a.artist_name.localeCompare(b.artist_name));
    return { top, watch, ruled, meta };
  } catch {
    // The planner must render even if the database is unreachable at build.
    return { top: [], watch: [], ruled: [], meta: null };
  }
}

export default async function HomePage() {
  const jsonLd = [buildFestivalJsonLd(), buildSiteJsonLd()];
  const oracle = await loadOracle();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PressShell current="/" auth={false}>
        <FolkPlannerApp {...getScheduleHydrationData()} lead={
            <>
              <FestivalCalendar />
              <OracleTeaser {...oracle} />
            </>
          } />
      </PressShell>
    </>
  );
}
