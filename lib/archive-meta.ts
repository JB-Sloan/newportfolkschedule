import type { Metadata } from "next";
import { stageLabel } from "@/lib/archive-data";
import { SITE_NAME } from "@/lib/seo";

export { formatDate, getArtistMeta, getEditionMeta, getSetMeta, nameList, yearSpan } from "@/lib/archive-data";

/**
 * Titles, descriptions and link-preview text for the archive pages. Each page
 * declares its own canonical URL so search engines index it in its own right
 * (the root layout used to make every page canonical to the home page).
 */

const clip = (s: string, max = 158) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\s,;:·-]+\S*$/, "")}…`);

/**
 * Metadata for one indexable page, with its own canonical and preview text.
 * Setting openGraph here drops the inherited root image, so pages without an
 * opengraph-image file of their own name the root one. Pages with their own
 * file pass `ownImage`, since an explicit image here would replace it.
 */
export function pageMeta({
  title,
  description,
  path,
  ownImage = false
}: {
  title: string;
  description: string;
  path: string;
  ownImage?: boolean;
}): Metadata {
  const desc = clip(description);
  // Even `images: undefined` overrides the file, so the key must be absent.
  const images = ownImage ? {} : { images: ["/opengraph-image"] };
  return {
    title: { absolute: title },
    description: desc,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_US", url: path, title, description: desc, ...images },
    twitter: { card: "summary_large_image", title, description: desc, ...images }
  };
}

/** "the Fort Stage", "the Quad stage". */
export const stagePhrase = (stage: string) => `the ${stageLabel(stage)}`;

