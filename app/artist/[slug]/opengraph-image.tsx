import { getArtistMeta, yearSpan } from "@/lib/archive-data";
import { OG_SIZE, sleeveImage } from "@/lib/og";

export const runtime = "edge";
export const alt = "A Newport Folk Festival artist in the fan-kept archive";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 86400;

export default async function Image({ params }: { params: { slug: string } }) {
  const a = await getArtistMeta(params.slug);
  if (!a) return sleeveImage({ kicker: "Newport Folk archive", title: "Newport Folk, kept by its fans", lines: [] });
  const n = a.years.length;
  return sleeveImage({
    kicker: "At Newport Folk",
    title: a.name,
    lines: [
      n ? `${n} ${n === 1 ? "appearance" : "appearances"} · ${yearSpan(a.years[0], a.years[n - 1])}` : "Not on a Newport bill yet",
      a.stageMates ? `${a.stageMates} documented stage-mates` : ""
    ]
  });
}
