import { PressShell } from "@/components/PressShell";
import { FolkPlannerApp } from "@/components/FolkPlannerApp";
import { FestivalCalendar } from "@/components/FestivalCalendar";
import { OracleTeaser } from "@/components/OracleTeaser";
import { getScheduleHydrationData } from "@/lib/data";
import { createPublicClient, getBoard, getRuledOut, type BoardRow, type RuledOut } from "@/lib/oracle";
import { buildFestivalJsonLd, buildSiteJsonLd } from "@/lib/seo";

// Static for offline use, refreshed hourly so the Oracle slot stays current.
export const revalidate = 3600;

async function loadOracle(): Promise<{ top: BoardRow[]; ruled: RuledOut[] }> {
  try {
    const supabase = createPublicClient();
    const [top, ruled] = await Promise.all([
      getBoard(supabase, { tiers: ["lock", "likely"], limit: 40 }),
      getRuledOut(supabase)
    ]);
    return { top, ruled };
  } catch {
    // The planner must render even if the database is unreachable at build.
    return { top: [], ruled: [] };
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
              <OracleTeaser top={oracle.top} ruled={oracle.ruled} />
            </>
          } />
      </PressShell>
    </>
  );
}
