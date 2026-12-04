"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/bingo";
import { slugify } from "@/lib/slug";
import { requireModerator } from "@/lib/supabase/moderator";
import { createClient } from "@/lib/supabase/server";
import { cleanWish, isWishStatus, isWishType, type WishStatus, type WishType } from "@/lib/wishlist";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

async function signedIn() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  return user ? { supabase, userId: user.id } : null;
}

/** Add a wish and give it the author's own vote. */
export async function addWish(input: { type: WishType; title: string }): Promise<{ ok: true } | Fail> {
  const me = await signedIn();
  if (!me) return fail("Sign in to add a wish.");
  const { supabase, userId } = me;
  if (!isWishType(input.type)) return fail("Pick a kind of wish.");
  const title = cleanWish(input.title);
  const base = slugify(title);
  if (title.length < 2 || !base) return fail("Write a few words for your wish.");

  const { data: category } = await supabase.from("forum_categories").select("id").eq("slug", "wishlist").maybeSingle();
  if (!category) return fail("The wishlist isn't available right now.");

  const { data: taken, error: takenError } = await supabase
    .from("topics")
    .select("slug, wish_type, title")
    .eq("category_id", category.id)
    .like("slug", `${base}%`);
  if (takenError) return fail(takenError.message);
  const same = (taken ?? []).find((t) => t.wish_type === input.type && slugify(t.title) === base);
  if (same) return fail(`“${same.title}” is already on the list. Give it a vote instead.`);
  const used = new Set((taken ?? []).map((t) => String(t.slug)));
  let slug = base;
  for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;

  // Link the artist when the wish is just their name.
  let artistId: string | null = null;
  if (input.type === "come_back" || input.type === "first_timer") {
    const { data: artist } = await supabase.from("artists").select("id").eq("slug", base).maybeSingle();
    artistId = artist?.id ?? null;
  }

  const { data: wish, error } = await supabase
    .from("topics")
    .insert({
      category_id: category.id,
      kind: "wishlist",
      title,
      slug,
      author_id: userId,
      artist_id: artistId,
      wish_type: input.type
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "42501") return fail("Your account can't post right now.");
    return fail(error.message);
  }
  await supabase.from("votes").insert({ entity_table: "topics", entity_id: wish.id, user_id: userId, value: 1 });
  revalidatePath("/wishlists");
  return { ok: true };
}

export async function toggleVote(input: { wishId: string }): Promise<{ ok: true; voted: boolean; score: number } | Fail> {
  const me = await signedIn();
  if (!me) return fail("Sign in to vote.");
  const { supabase, userId } = me;
  if (!isUuid(input.wishId)) return fail("That wish no longer exists.");

  const { data: mine } = await supabase
    .from("votes")
    .select("id")
    .eq("entity_table", "topics")
    .eq("entity_id", input.wishId)
    .eq("user_id", userId)
    .maybeSingle();
  const { error } = mine
    ? await supabase.from("votes").delete().eq("id", mine.id)
    : await supabase.from("votes").insert({ entity_table: "topics", entity_id: input.wishId, user_id: userId, value: 1 });
  if (error) return fail(error.code === "42501" ? "Your account can't vote right now." : error.message);

  const { data: wish } = await supabase.from("topics").select("vote_score").eq("id", input.wishId).maybeSingle();
  revalidatePath("/wishlists");
  return { ok: true, voted: !mine, score: wish?.vote_score ?? 0 };
}

export async function setWishStatus(input: { wishId: string; status: WishStatus }): Promise<{ ok: true } | Fail> {
  const supabase = createClient();
  const gate = await requireModerator(supabase);
  if ("error" in gate) return fail(gate.error);
  if (!isUuid(input.wishId) || !isWishStatus(input.status)) return fail("Unknown wish or status.");
  const { error } = await supabase.from("topics").update({ wishlist_status: input.status }).eq("id", input.wishId);
  if (error) return fail(error.message);
  revalidatePath("/wishlists");
  return { ok: true };
}

/**
 * Moderators hide a wish. Authors can delete their own until someone else
 * votes for it.
 */
export async function removeWish(input: { wishId: string }): Promise<{ ok: true } | Fail> {
  const me = await signedIn();
  if (!me) return fail("Please sign in.");
  const { supabase, userId } = me;
  if (!isUuid(input.wishId)) return fail("That wish no longer exists.");

  const gate = await requireModerator(supabase);
  if (!("error" in gate)) {
    const { error } = await supabase.from("topics").update({ status: "hidden" }).eq("id", input.wishId);
    if (error) return fail(error.message);
  } else {
    const { data: wish } = await supabase.from("topics").select("author_id").eq("id", input.wishId).maybeSingle();
    if (!wish || wish.author_id !== userId) return fail("You can only remove your own wishes.");
    const { count } = await supabase
      .from("votes")
      .select("*", { count: "exact", head: true })
      .eq("entity_table", "topics")
      .eq("entity_id", input.wishId)
      .neq("user_id", userId);
    if (count) return fail("Other fans have voted for this wish, so it stays.");
    await supabase.from("votes").delete().eq("entity_table", "topics").eq("entity_id", input.wishId).eq("user_id", userId);
    const { error } = await supabase.from("topics").delete().eq("id", input.wishId);
    if (error) return fail(error.message);
  }
  revalidatePath("/wishlists");
  return { ok: true };
}
