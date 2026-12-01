import { formatDate, getSetMeta, stageLabel } from "@/lib/archive-data";
import { OG_SIZE, sleeveImage } from "@/lib/og";

export const runtime = "edge";
export const alt = "A Newport Folk Festival set in the fan-kept archive";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 86400;

export default async function Image({ params }: { params: { year: string; slug: string } }) {
  const s = await getSetMeta(Number(params.year), params.slug);
  if (!s) return sleeveImage({ kicker: "Newport Folk archive", title: "Newport Folk, kept by its fans", lines: [] });
  const where = [s.stage ? stageLabel(s.stage) : "", s.date ? formatDate(s.date) : ""].filter(Boolean).join(" · ");
  return sleeveImage({
    kicker: `Newport Folk ${s.year}`,
    title: s.name,
    lines: [where, s.songs ? `Setlist: ${s.songs} ${s.songs === 1 ? "song" : "songs"}` : ""]
  });
}
