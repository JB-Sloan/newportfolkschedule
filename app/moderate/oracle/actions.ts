"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/bingo";
import { indexArtists, MAX_BILLED_NAME, suggestArtists } from "@/lib/lineup";
import { slugify } from "@/lib/slug";
import { loadArtists } from "@/lib/supabase/artists";
import { requireModerator } from "@/lib/supabase/moderator";
import { createClient } from "@/lib/supabase/server";
import {
  COMPUTED_FEATURES,
  isHttpUrl,
  isIsoDate,
  MAX_DETAIL,
  MAX_EXPLANATION,
  MAX_NOTE,
  MAX_PLACE,
  MAX_SOURCE_TITLE,
  REASON_LABEL,
  type Reason
} from "./rules";

/**
 * Writes for /moderate/oracle (E6-12). RLS limits every insert and update on
 * oracle_confirmations / oracle_ruled_out / oracle_evidence to is_moderator()
 * (0024, 0026); the gate here just turns that into a readable message. Rows
 * are never deleted: confirmations and rulings are withdrawn and evidence is
 * retracted, so post-mortems can see them.
 */

type Fail = { ok: false; error: string };
export type OracleResult = { ok: true } | Fail;
type Client = ReturnType<typeof createClient>;

/** Artist chosen in the picker. `id: null` creates a new archive artist with `type`. */
export type ArtistPick = { id: string | null; name: string; type?: "person" | "group" };
export type ArtistMatch = { id: string; name: string; slug: string };

export type RulingInput = {
  artist: ArtistPick;
  reason: Reason;
  permanent: boolean;
  detail: string;
  conflictDate: string;
  conflictPlace: string;
  sourceUrl: string;
  sourceTitle: string;
  checkedOn: string;
};

export type EvidenceInput = {
  artist: ArtistPick;
  featureKey: string;
  strength: number;
  explanation: string;
  observedOn: string;
  sourceUrl: string;
  sourceTitle: string;
  checkedOn: string;
};

const fail = (error: string): Fail => ({ ok: false, error });
const clean = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();

async function moderatorClient(): Promise<{ supabase: Client } | { error: string }> {
  const supabase = createClient();
  const gate = await requireModerator(supabase);
  return "error" in gate ? { error: gate.error } : { supabase };
}

type Target = { id: string; year: number; start_date: string | null; end_date: string | null };

/** The edition being predicted (public.oracle_target_edition(), now 2027). */
async function targetEdition(supabase: Client): Promise<Target | { error: string }> {
  const { data: id, error } = await supabase.rpc("oracle_target_edition");
  if (error) return { error: error.message };
  if (!id) return { error: "There is no edition to predict yet." };
  const { data: ed, error: edError } = await supabase
    .from("editions")
    .select("id, year, start_date, end_date")
    .eq("id", id)
    .maybeSingle();
  if (edError) return { error: edError.message };
  return ed ?? { error: "The edition being predicted couldn't be loaded." };
}

function done(): OracleResult {
  revalidatePath("/moderate/oracle");
  revalidatePath("/"); // the board reads the register live
  return { ok: true };
}

/** UTC calendar day, `days` from now. */
const utcDay = (days = 0) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

function checkSource(url: string, title: string, checkedOn: string): string | null {
  if (!url) return "Add a source link. Every row needs one.";
  if (!isHttpUrl(url)) return "That source link isn't a valid http(s) URL.";
  if (title.length > MAX_SOURCE_TITLE) return `Keep the source title under ${MAX_SOURCE_TITLE} characters.`;
  if (!isIsoDate(checkedOn)) return "Enter the date you checked the source.";
  // A day of slack for time zones ahead of UTC.
  if (checkedOn > utcDay(1)) return "The checked date can't be in the future.";
  if (checkedOn < "2020-01-01") return "That checked date is too far back.";
  return null;
}

/** Validate a pick without writing anything. New artists are created only after the row passes. */
function checkPick(pick: ArtistPick): string | null {
  if (!pick || typeof pick !== "object") return "Choose an artist.";
  if (pick.id !== null) return isUuid(String(pick.id)) ? null : "Choose an artist.";
  return slugify(clean(pick.name, MAX_BILLED_NAME)) ? null : "Enter the artist's name.";
}

/** Existing artist id, or create the archive artist the moderator asked for. */
async function resolveArtist(supabase: Client, pick: ArtistPick): Promise<{ id: string; name: string } | { error: string }> {
  if (pick.id) {
    const { data, error } = await supabase.from("artists").select("id, name").eq("id", pick.id).maybeSingle();
    if (error) return { error: error.message };
    return data ?? { error: "That artist no longer exists. Find them again." };
  }
  const name = clean(pick.name, MAX_BILLED_NAME);
  const slug = slugify(name);
  const loaded = await loadArtists(supabase);
  if ("error" in loaded) return { error: loaded.error };
  // Someone may have added them since the picker ran.
  const existing = indexArtists(loaded.artists).get(slug);
  if (existing) return { id: existing.id, name: existing.name };
  const { data, error } = await supabase
    .from("artists")
    .insert({ slug, name, artist_type: pick.type === "person" ? "person" : "group" })
    .select("id, name")
    .single();
  if (error) return { error: error.message };
  return data;
}

/** Exact or near matches for a name, using the same rules as the announcement tool. */
export async function findArtist(input: {
  name: string;
}): Promise<{ ok: true; name: string; match: ArtistMatch | null; suggestions: ArtistMatch[] } | Fail> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  const name = clean(input?.name, MAX_BILLED_NAME);
  if (!slugify(name)) return fail("Enter an artist's name.");
  const loaded = await loadArtists(mod.supabase);
  if ("error" in loaded) return fail(loaded.error);
  const match = indexArtists(loaded.artists).get(slugify(name)) ?? null;
  const ref = (a: ArtistMatch) => ({ id: a.id, name: a.name, slug: a.slug });
  return {
    ok: true,
    name,
    match: match ? ref(match) : null,
    suggestions: match ? [] : suggestArtists(name, loaded.artists, 6).map(ref)
  };
}

export async function addRuling(input: RulingInput): Promise<OracleResult> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  const { supabase } = mod;

  const pickError = checkPick(input?.artist);
  if (pickError) return fail(pickError);
  const reason = input.reason;
  if (!(reason in REASON_LABEL)) return fail("Choose a reason.");
  const permanent = Boolean(input.permanent);
  if (reason === "deceased" && !permanent) return fail("A death is a permanent ruling.");
  if (reason === "tour_conflict" && permanent) return fail("A tour conflict applies to one edition, not permanently.");

  const detail = clean(input.detail, MAX_DETAIL + 1);
  if (!detail) return fail("Add a one-sentence public detail.");
  if (detail.length > MAX_DETAIL) return fail(`Keep the detail under ${MAX_DETAIL} characters.`);

  const target = await targetEdition(supabase);
  if ("error" in target) return fail(target.error);

  let conflictDate: string | null = null;
  let conflictPlace: string | null = null;
  if (reason === "tour_conflict") {
    conflictDate = String(input.conflictDate ?? "").trim();
    conflictPlace = clean(input.conflictPlace, MAX_PLACE + 1);
    if (!isIsoDate(conflictDate)) return fail("Enter the date of the competing booking.");
    if (!conflictPlace) return fail("Enter where the competing booking is.");
    if (conflictPlace.length > MAX_PLACE) return fail(`Keep the place under ${MAX_PLACE} characters.`);
    if (target.start_date && target.end_date && (conflictDate < target.start_date || conflictDate > target.end_date)) {
      return fail(
        `The competing date has to fall on festival weekend (${target.start_date} to ${target.end_date}). Anything else isn't a ruling.`
      );
    }
  }

  const sourceUrl = String(input.sourceUrl ?? "").trim();
  const sourceTitle = clean(input.sourceTitle, MAX_SOURCE_TITLE + 1);
  const checkedOn = String(input.checkedOn ?? "").trim();
  const sourceError = checkSource(sourceUrl, sourceTitle, checkedOn);
  if (sourceError) return fail(sourceError);

  const artist = await resolveArtist(supabase, input.artist);
  if ("error" in artist) return fail(artist.error);

  const editionId = permanent ? null : target.id;
  let dupe = supabase
    .from("oracle_ruled_out")
    .select("id")
    .eq("artist_id", artist.id)
    .eq("reason", reason)
    .is("withdrawn_at", null);
  dupe = editionId ? dupe.eq("edition_id", editionId) : dupe.is("edition_id", null);
  const { data: existing, error: dupeError } = await dupe.limit(1);
  if (dupeError) return fail(dupeError.message);
  if (existing?.length) {
    return fail(`${artist.name} already has an active “${REASON_LABEL[reason]}” ruling. Withdraw it before adding a new one.`);
  }

  const { error } = await supabase.from("oracle_ruled_out").insert({
    artist_id: artist.id,
    edition_id: editionId,
    reason,
    detail,
    conflict_date: conflictDate,
    conflict_place: conflictPlace,
    source_url: sourceUrl,
    source_title: sourceTitle || null,
    checked_on: checkedOn
  });
  if (error) return fail(error.message);
  return done();
}

export async function withdrawRuling(input: { id: string; note: string }): Promise<OracleResult> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  if (!isUuid(String(input?.id))) return fail("Unknown ruling.");
  const note = clean(input.note, MAX_NOTE + 1);
  if (!note) return fail("Say why it's withdrawn (date cancelled, reunion announced…).");
  if (note.length > MAX_NOTE) return fail(`Keep the note under ${MAX_NOTE} characters.`);

  const { data, error } = await mod.supabase
    .from("oracle_ruled_out")
    .update({ withdrawn_at: new Date().toISOString(), withdrawn_note: note })
    .eq("id", input.id)
    .is("withdrawn_at", null)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("That ruling was already withdrawn.");
  return done();
}

export type ConfirmationInput = {
  artist: ArtistPick;
  detail: string;
  statementDate: string;
  sourceUrl: string;
  sourceTitle: string;
  checkedOn: string;
};

/**
 * A sourced public statement that the artist will play (0026). Wave
 * announcements are locks already and need no row. Returns whether the
 * artist still has an active ruling, which the confirmation now outranks.
 */
export async function addConfirmation(input: ConfirmationInput): Promise<{ ok: true; staleRuling: boolean } | Fail> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  const { supabase } = mod;

  const pickError = checkPick(input?.artist);
  if (pickError) return fail(pickError);
  const detail = clean(input.detail, MAX_DETAIL + 1);
  if (!detail) return fail("Say what was announced, in one public sentence.");
  if (detail.length > MAX_DETAIL) return fail(`Keep the detail under ${MAX_DETAIL} characters.`);
  const statementDate = String(input.statementDate ?? "").trim();
  if (statementDate && !isIsoDate(statementDate)) return fail("The statement date isn't a valid date.");
  if (statementDate && statementDate > utcDay(1)) return fail("The statement date can't be in the future.");

  const sourceUrl = String(input.sourceUrl ?? "").trim();
  const sourceTitle = clean(input.sourceTitle, MAX_SOURCE_TITLE + 1);
  const checkedOn = String(input.checkedOn ?? "").trim();
  const sourceError = checkSource(sourceUrl, sourceTitle, checkedOn);
  if (sourceError) return fail(sourceError);

  const target = await targetEdition(supabase);
  if ("error" in target) return fail(target.error);
  const artist = await resolveArtist(supabase, input.artist);
  if ("error" in artist) return fail(artist.error);

  const [confirmed, announced, rulings] = await Promise.all([
    supabase
      .from("oracle_confirmations")
      .select("id")
      .eq("artist_id", artist.id)
      .eq("edition_id", target.id)
      .is("withdrawn_at", null)
      .limit(1),
    supabase.from("lineup_announcements").select("id").eq("artist_id", artist.id).eq("edition_id", target.id).limit(1),
    supabase
      .from("oracle_ruled_out")
      .select("id")
      .eq("artist_id", artist.id)
      .or(`edition_id.is.null,edition_id.eq.${target.id}`)
      .is("withdrawn_at", null)
      .limit(1)
  ]);
  const lookupError = confirmed.error ?? announced.error ?? rulings.error;
  if (lookupError) return fail(lookupError.message);
  if (confirmed.data?.length) return fail(`${artist.name} is already confirmed for ${target.year}. Withdraw that one first to replace it.`);
  if (announced.data?.length) {
    return fail(`${artist.name} was announced in a ${target.year} wave, so they're a lock already. No statement needed.`);
  }

  const { error } = await supabase.from("oracle_confirmations").insert({
    artist_id: artist.id,
    edition_id: target.id,
    detail,
    statement_date: statementDate || null,
    source_url: sourceUrl,
    source_title: sourceTitle || null,
    checked_on: checkedOn
  });
  if (error) return fail(error.message);
  done();
  return { ok: true, staleRuling: Boolean(rulings.data?.length) };
}

export async function withdrawConfirmation(input: { id: string; note: string }): Promise<OracleResult> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  if (!isUuid(String(input?.id))) return fail("Unknown confirmation.");
  const note = clean(input.note, MAX_NOTE + 1);
  if (!note) return fail("Say why it's withdrawn (artist pulled out, statement misread…).");
  if (note.length > MAX_NOTE) return fail(`Keep the note under ${MAX_NOTE} characters.`);

  const { data, error } = await mod.supabase
    .from("oracle_confirmations")
    .update({ withdrawn_at: new Date().toISOString(), withdrawn_note: note })
    .eq("id", input.id)
    .is("withdrawn_at", null)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("That confirmation was already withdrawn.");
  return done();
}

export async function addEvidence(input: EvidenceInput): Promise<OracleResult> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  const { supabase } = mod;

  const pickError = checkPick(input?.artist);
  if (pickError) return fail(pickError);

  const { data: feature, error: featureError } = await supabase
    .from("prediction_features")
    .select("key, name, is_active")
    .eq("key", String(input.featureKey ?? ""))
    .maybeSingle();
  if (featureError) return fail(featureError.message);
  if (!feature) return fail("Choose a feature.");
  if (COMPUTED_FEATURES.has(feature.key)) return fail("That feature is computed from the archive. It can't take evidence.");
  if (!feature.is_active) return fail(`${feature.name} is switched off in the model.`);

  const strength = Number(input.strength);
  if (!Number.isFinite(strength) || strength <= 0 || strength > 1) return fail("Strength must be above 0 and at most 1.");

  const explanation = clean(input.explanation, MAX_EXPLANATION + 1);
  if (!explanation) return fail("Add a short public explanation.");
  if (explanation.length > MAX_EXPLANATION) return fail(`Keep the explanation under ${MAX_EXPLANATION} characters.`);

  const observedOn = String(input.observedOn ?? "").trim();
  if (observedOn && !isIsoDate(observedOn)) return fail("The date of the fact isn't a valid date.");

  const sourceUrl = String(input.sourceUrl ?? "").trim();
  const sourceTitle = clean(input.sourceTitle, MAX_SOURCE_TITLE + 1);
  const checkedOn = String(input.checkedOn ?? "").trim();
  const sourceError = checkSource(sourceUrl, sourceTitle, checkedOn);
  if (sourceError) return fail(sourceError);

  const target = await targetEdition(supabase);
  if ("error" in target) return fail(target.error);

  const artist = await resolveArtist(supabase, input.artist);
  if ("error" in artist) return fail(artist.error);

  // The same source twice would count as extra corroboration.
  const { data: existing, error: dupeError } = await supabase
    .from("oracle_evidence")
    .select("id")
    .eq("artist_id", artist.id)
    .eq("edition_id", target.id)
    .eq("feature_key", feature.key)
    .eq("source_url", sourceUrl)
    .is("retracted_at", null)
    .limit(1);
  if (dupeError) return fail(dupeError.message);
  if (existing?.length) return fail(`That source is already logged for ${artist.name} under ${feature.name}.`);

  const { error } = await supabase.from("oracle_evidence").insert({
    artist_id: artist.id,
    edition_id: target.id,
    feature_key: feature.key,
    strength: Math.round(strength * 10_000) / 10_000,
    explanation,
    observed_on: observedOn || null,
    source_url: sourceUrl,
    source_title: sourceTitle || null,
    checked_on: checkedOn
  });
  if (error) return fail(error.message);
  return done();
}

export async function retractEvidence(input: { id: string; note: string }): Promise<OracleResult> {
  const mod = await moderatorClient();
  if ("error" in mod) return fail(mod.error);
  if (!isUuid(String(input?.id))) return fail("Unknown evidence row.");
  const note = clean(input.note, MAX_NOTE + 1);
  if (!note) return fail("Say why it's retracted (wrong artist, date moved…).");
  if (note.length > MAX_NOTE) return fail(`Keep the note under ${MAX_NOTE} characters.`);

  const { data, error } = await mod.supabase
    .from("oracle_evidence")
    .update({ retracted_at: new Date().toISOString(), retracted_note: note })
    .eq("id", input.id)
    .is("retracted_at", null)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("That evidence was already retracted.");
  return done();
}
