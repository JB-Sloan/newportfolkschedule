import type { MetadataRoute } from "next";
import { manifest } from "@/lib/data";
import { SITE_URL } from "@/lib/seo";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Every public page worth finding: the planner, the Oracle, and the whole
 * archive (each edition, each set, each artist with a Newport appearance).
 * Rebuilt at most daily.
 */
export const revalidate = 86400;

const PAGE = 1000; // PostgREST's default row cap

type Client = ReturnType<typeof createPublicClient>;

async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return out;
  }
}

async function archiveEntries(supabase: Client): Promise<MetadataRoute.Sitemap> {
  const [editions, sets, artists] = await Promise.all([
    all<{ year: number }>((from, to) => supabase.from("editions").select("year").order("year").range(from, to)),
    all<{ slug: string; events: { editions: { year: number } | null } | null }>((from, to) =>
      supabase
        .from("sets")
        .select("slug, events(editions(year))")
        .order("id")
        .range(from, to)
        .returns<{ slug: string; events: { editions: { year: number } | null } | null }[]>()
    ),
    all<{ slug: string }>((from, to) =>
      supabase.from("artists").select("slug").eq("is_newport_alum", true).order("slug").range(from, to)
    )
  ]);
  const thisYear = new Date().getUTCFullYear();
  return [
    ...editions.map((e) => ({
      url: `${SITE_URL}/archive/${e.year}`,
      changeFrequency: (e.year >= thisYear ? "weekly" : "yearly") as "weekly" | "yearly",
      priority: 0.7
    })),
    ...sets
      .filter((s) => s.events?.editions?.year)
      .map((s) => ({
        url: `${SITE_URL}/archive/${s.events!.editions!.year}/${s.slug}`,
        changeFrequency: "monthly" as const,
        priority: 0.4
      })),
    ...artists.map((a) => ({ url: `${SITE_URL}/artist/${a.slug}`, changeFrequency: "monthly" as const, priority: 0.6 }))
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date(manifest.verifiedAt);
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/oracle`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/news`, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE_URL}/archive`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/setlists`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/sit-ins`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/wishlists`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE_URL}/bingo`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE_URL}/about`, lastModified, changeFrequency: "monthly", priority: 0.5 }
  ];
  try {
    return [...pages, ...(await archiveEntries(createPublicClient()))];
  } catch (err) {
    // A database hiccup shouldn't take the whole sitemap down.
    console.error("sitemap: archive entries skipped:", err);
    return pages;
  }
}
