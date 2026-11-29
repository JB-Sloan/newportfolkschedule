import type { Metadata } from "next";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";
import { manifest, policies } from "@/lib/data";

export const metadata: Metadata = {
  title: "About this Newport Folk 2026 planner",
  description:
    "How this unofficial Newport Folk Festival 2026 schedule planner is sourced and verified, plus festival policies on chairs, blankets, shade, and water.",
  alternates: { canonical: "/about" }
};

export default function AboutPage() {
  return (
    <PressShell auth={false} narrow>
      <h1>About this site</h1>
      <p className="lede mt-5">
        An unofficial, fan-made archive and planner for Newport Folk. It is not affiliated with or endorsed by Newport
        Festivals Foundation. Schedule information is subject to change, so confirm critical details with Newport Folk.
      </p>
      <section className="mt-10">
        <h2>Schedule data</h2>
        <p className="mt-3">
          Current schedule version: {manifest.scheduleVersion}. {manifest.notes}
        </p>
        <a className="text-link mt-2 inline-block" href={manifest.officialScheduleUrl}>
          Official schedule
        </a>
      </section>
      <section className="mt-10">
        <h2>Festival policies</h2>
        <div className="mt-4 space-y-6">
          {policies.map((policy) => (
            <article key={policy.id}>
              <h3 className="text-lg">{policy.title}</h3>
              <p className="mt-1">{policy.summary}</p>
              <a className="text-link mt-1 inline-block" href={policy.officialSourceUrl}>
                Official source
              </a>
            </article>
          ))}
        </div>
      </section>
      <Link className="btn mt-10" href="/">
        Open the planner
      </Link>
    </PressShell>
  );
}
