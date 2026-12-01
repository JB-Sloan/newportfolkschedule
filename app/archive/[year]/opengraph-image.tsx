import { getEditionMeta, nameList } from "@/lib/archive-data";
import { OG_SIZE, sleeveImage } from "@/lib/og";

export const runtime = "edge";
export const alt = "A Newport Folk Festival lineup in the fan-kept archive";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 86400;

export default async function Image({ params }: { params: { year: string } }) {
  const e = await getEditionMeta(Number(params.year));
  if (!e) return sleeveImage({ kicker: "Newport Folk archive", title: "Newport Folk, kept by its fans", lines: [] });
  return sleeveImage({
    kicker: "Newport Folk Festival",
    title: e.isCancelled ? `${e.year} · cancelled` : String(e.year),
    lines: e.isUpcoming
      ? ["Lineup to be announced"]
      : [`${e.setCount} ${e.setCount === 1 ? "act" : "acts"} on the bill`, e.names.length ? nameList(e.names, 3) : ""]
  });
}
