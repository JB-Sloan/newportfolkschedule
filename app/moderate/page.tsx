import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { createClient } from "@/lib/supabase/server";
import { ModerateActions } from "./ModerateActions";
import { ReportActions } from "./ReportActions";

/**
 * Moderation queue: pending and disputed guest performances awaiting review.
 * Gated to moderators/admins. Confirming casts the moderator's confirm vote
 * (auto-promotes via the recompute trigger); rejecting hides the claim.
 */
export const dynamic = "force-dynamic";

const ROLE_LABEL: Record<string, string> = {
  sit_in: "Sit-in",
  guest_vocal: "Guest vocal",
  surprise_guest: "Surprise guest",
  host: "Host",
  curator: "Curator"
};

type Row = {
  id: string;
  role: string;
  instruments: string[] | null;
  status: string;
  confirm_count: number;
  dispute_count: number;
  artists: { name: string; slug: string } | null;
  sets: { billed_name: string; slug: string; events: { date: string; editions: { year: number } | null } | null } | null;
};
type ReportRow = {
  id: string;
  entity_table: string;
  entity_id: string;
  reason: string;
  details: string | null;
  created_at: string;
};
type PerfMeta = {
  id: string;
  artists: { name: string } | null;
  sets: { slug: string; events: { editions: { year: number } | null } | null } | null;
};

export default async function ModeratePage() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <PressShell narrow>
        <h1>Moderation</h1>
        <p className="lede mt-4">
          <Link href="/login" className="font-bold underline">
            Sign in
          </Link>{" "}
          with a moderator account to review submissions.
        </p>
      </PressShell>
    );
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const isMod = profile?.role === "moderator" || profile?.role === "admin";
  if (!isMod) {
    return (
      <PressShell narrow>
        <h1>Moderation</h1>
        <p className="lede mt-4">This area is for moderators. Your account doesn’t have access.</p>
      </PressShell>
    );
  }

  const { data } = await supabase
    .from("performances")
    .select(
      "id, role, instruments, status, confirm_count, dispute_count, artists(name, slug), sets(billed_name, slug, events(date, editions(year)))"
    )
    .in("status", ["pending", "disputed"])
    .order("created_at", { ascending: false })
    .returns<Row[]>();

  const rows = data ?? [];

  // Mark which claims carry a source citation (helps the reviewer).
  const cited = new Set<string>();
  if (rows.length) {
    const { data: cites } = await supabase
      .from("citations")
      .select("entity_id")
      .eq("entity_table", "performances")
      .in("entity_id", rows.map((r) => r.id))
      .returns<{ entity_id: string }[]>();
    for (const c of cites ?? []) cited.add(c.entity_id);
  }

  // Open reports (any entity). For performance reports, resolve the guest+set.
  const { data: reportData } = await supabase
    .from("reports")
    .select("id, entity_table, entity_id, reason, details, created_at")
    .eq("status", "open")
    .order("created_at", { ascending: true })
    .returns<ReportRow[]>();
  const reports = reportData ?? [];

  const perfMeta = new Map<string, { name: string; year?: number; slug?: string }>();
  const perfReportIds = reports.filter((r) => r.entity_table === "performances").map((r) => r.entity_id);
  if (perfReportIds.length) {
    const { data: perfs } = await supabase
      .from("performances")
      .select("id, artists(name), sets(slug, events(editions(year)))")
      .in("id", perfReportIds)
      .returns<PerfMeta[]>();
    for (const p of perfs ?? []) {
      perfMeta.set(p.id, {
        name: p.artists?.name ?? "Unknown",
        year: p.sets?.events?.editions?.year,
        slug: p.sets?.slug
      });
    }
  }

  return (
    <PressShell narrow>
      <h1>Moderation queue</h1>
      <p className="lede mt-4">
        {rows.length} {rows.length === 1 ? "claim" : "claims"} awaiting review (pending or disputed guest performances).
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/moderate/waves" className="btn">
          Announcement waves
        </Link>
        <Link href="/moderate/oracle" className="btn">
          Oracle research
        </Link>
        <Link href="/moderate/artists" className="btn">
          Merge artists
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 bg-white p-4 text-sm text-note">
          Nothing to review right now. New sit-in submissions land here until confirmed.
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((r) => {
            const year = r.sets?.events?.editions?.year;
            return (
              <li key={r.id} className="bg-white p-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className=" liner note text-sm">{ROLE_LABEL[r.role] ?? r.role}</span>
                  {r.artists?.slug ? (
                    <Link href={`/artist/${r.artists.slug}`} className="font-black underline">
                      {r.artists.name}
                    </Link>
                  ) : (
                    <span className="font-black">{r.artists?.name ?? "Unknown"}</span>
                  )}
                  {r.instruments?.length ? <span className="text-sm text-note">{r.instruments.join(", ")}</span> : null}
                  <span
                    className={
                      "px-2 py-0.5 text-sm font-bold " +
                      (r.status === "disputed" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800")
                    }
                  >
                    {r.status}
                  </span>
                  {cited.has(r.id) ? (
                    <span className="tag tag-ink">source</span>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-note">
                    with{" "}
                    {year && r.sets?.slug ? (
                      <Link href={`/archive/${year}/${r.sets.slug}`} className="font-bold underline">
                        {r.sets?.billed_name}
                      </Link>
                    ) : (
                      <span className="font-bold">{r.sets?.billed_name}</span>
                    )}{" "}
                    {year ? <span className="text-note">· {year}</span> : null}
                    <span className="text-note"> · ✓ {r.confirm_count} ✗ {r.dispute_count}</span>
                  </p>
                  <ModerateActions performanceId={r.id} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-12">Reports</h2>
      <p className="lede mt-4">
        {reports.length} open {reports.length === 1 ? "report" : "reports"} from the community.
      </p>
      {reports.length === 0 ? (
        <p className="mt-4 bg-white p-4 text-sm text-note">No open reports.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reports.map((rep) => {
            const meta = rep.entity_table === "performances" ? perfMeta.get(rep.entity_id) : undefined;
            return (
              <li key={rep.id} className="bg-white p-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="tag capitalize">
                    {rep.reason.replace("_", " ")}
                  </span>
                  {meta ? (
                    meta.year && meta.slug ? (
                      <Link href={`/archive/${meta.year}/${meta.slug}`} className="font-bold underline">
                        {meta.name}
                      </Link>
                    ) : (
                      <span className="font-bold">{meta.name}</span>
                    )
                  ) : (
                    <span className="text-sm text-note">
                      {rep.entity_table} · {rep.entity_id.slice(0, 8)}
                    </span>
                  )}
                  {meta?.year ? <span className="text-sm text-note">{meta.year}</span> : null}
                </div>
                {rep.details ? <p className="lede mt-4">“{rep.details}”</p> : null}
                <div className="mt-2">
                  <ReportActions reportId={rep.id} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PressShell>
  );
}
