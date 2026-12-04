import assert from "node:assert/strict";
import { duplicateKey, findDuplicates } from "@/lib/artist-merge";
import { countPicks, emptySlots, FREE_POSITION, isBingoOpen, nextEmpty, sanitizeSlots, shuffleSlots } from "@/lib/bingo";
import { estimateCalendar, firstWeekday, untilText, type CalendarData } from "@/lib/calendar";
import calendarData from "@/data/festival-calendar.json";
import { findConflicts } from "@/lib/conflicts";
import { indexArtists, parseLineup, suggestArtists } from "@/lib/lineup";
import { generateIcs } from "@/lib/ics";
import { decodeSharePlan, encodeSharePlan } from "@/lib/share-plan";
import { buildSocialPost } from "@/lib/social-post";
import {
  cleanBillingName,
  normalizeArtistName,
  pickBestArtistMatch,
  tracksPerResolvedArtist,
  type ArtistMap
} from "@/lib/spotify";
import { buildPlaylistInOwnerAccount } from "@/lib/spotify-server";
import {
  categoryStrength,
  connectedArtists,
  deriveHistoricalBaseRate,
  likelihoodLabel,
  rankSuspects,
  scoreSuspect
} from "@/lib/surprise";
import {
  buildHistoryRecords,
  getArtistHistory,
  matchHistoricalArtist,
  normalizeHistoryName,
  summarizeHistory
} from "@/lib/history";
import type { SurpriseEvidence } from "@/lib/schemas";
import {
  buildOpenMeteoUrl,
  describeWeatherCode,
  formatClock,
  formatHourLabel,
  normalizeForecast,
  weatherAdvice
} from "@/lib/weather";
import { artists, artistsById, historicalYears, historySummaries, manifest, scheduleItems, stagesById } from "@/lib/data";
import type { Artist, HistoricalYear, ScheduleItem, SelectionMap, Stage } from "@/lib/schemas";

const stages: Stage[] = [
  {
    id: "a",
    name: "A",
    shortName: "A",
    description: "A",
    seating: { summary: "Unknown", status: "unknown" },
    shade: { summary: "Unknown", status: "unknown" },
    blankets: { summary: "Unknown", status: "unknown" },
    chairs: { summary: "Unknown", status: "unknown" },
    surface: { summary: "Unknown", status: "unknown" },
    accessibility: { summary: "Unknown", status: "unknown" },
    amenities: [],
    transitions: { b: 10 },
    sources: []
  },
  {
    id: "b",
    name: "B",
    shortName: "B",
    description: "B",
    seating: { summary: "Unknown", status: "unknown" },
    shade: { summary: "Unknown", status: "unknown" },
    blankets: { summary: "Unknown", status: "unknown" },
    chairs: { summary: "Unknown", status: "unknown" },
    surface: { summary: "Unknown", status: "unknown" },
    accessibility: { summary: "Unknown", status: "unknown" },
    amenities: [],
    transitions: { a: 10 },
    sources: []
  }
];

function item(
  id: string,
  stageId: string,
  start: string,
  end: string,
  artistId = id,
  date: ScheduleItem["date"] = "2026-07-24"
): ScheduleItem {
  return {
    id,
    artistId,
    stageId,
    date,
    start,
    end,
    kind: "artist",
    status: "scheduled",
    officialSourceUrl: "https://newportfolk.org/schedule"
  };
}

function testConflicts() {
  const overlapping = [
    item("2026-07-24-alpha", "a", "2026-07-24T12:00:00-04:00", "2026-07-24T13:00:00-04:00"),
    item("2026-07-24-beta", "b", "2026-07-24T12:30:00-04:00", "2026-07-24T13:30:00-04:00")
  ];
  const overlappingSelections: SelectionMap = {
    "2026-07-24-alpha": "must",
    "2026-07-24-beta": "interested"
  };
  const overlap = findConflicts(overlapping, overlappingSelections, 10, stages);
  assert.equal(overlap[0].type, "overlap");
  assert.equal(overlap[0].overlapMinutes, 30);

  const sameStage = [
    item("2026-07-24-alpha", "a", "2026-07-24T12:00:00-04:00", "2026-07-24T13:00:00-04:00"),
    item("2026-07-24-beta", "a", "2026-07-24T13:00:00-04:00", "2026-07-24T14:00:00-04:00")
  ];
  assert.equal(findConflicts(sameStage, overlappingSelections, 10, stages).length, 0);

  const tight = [
    item("2026-07-24-alpha", "a", "2026-07-24T12:00:00-04:00", "2026-07-24T13:00:00-04:00"),
    item("2026-07-24-beta", "b", "2026-07-24T13:05:00-04:00", "2026-07-24T14:00:00-04:00")
  ];
  const transition = findConflicts(tight, overlappingSelections, 10, stages);
  assert.equal(transition[0].type, "transition");
  assert.equal(transition[0].availableTransitionMinutes, 5);
}

function testSharePlan() {
  const encoded = encodeSharePlan({
    version: "2026.official.1",
    transitionBufferMinutes: 10,
    selections: {
      "2026-07-24-alpha": "must",
      "2026-07-24-beta": "interested"
    }
  });

  assert.deepEqual(decodeSharePlan(encoded), {
    version: "2026.official.1",
    transitionBufferMinutes: 10,
    selections: {
      "2026-07-24-alpha": "must",
      "2026-07-24-beta": "interested"
    }
  });
}

function testSocialPost() {
  const socialArtists = {
    "brother-wallace": { name: "Brother Wallace" },
    "courtney-marie-andrews": { name: "Courtney Marie Andrews" },
    "tiny-habits": { name: "Tiny Habits" }
  };
  const picks = [
    item("2026-07-24-courtney-marie-andrews", "b", "2026-07-24T12:05:00-04:00", "2026-07-24T12:50:00-04:00", "courtney-marie-andrews"),
    item("2026-07-24-brother-wallace", "a", "2026-07-24T11:05:00-04:00", "2026-07-24T11:50:00-04:00", "brother-wallace"),
    item("2026-07-24-tiny-habits", "a", "2026-07-24T12:30:00-04:00", "2026-07-24T13:20:00-04:00", "tiny-habits")
  ];

  const post = buildSocialPost(picks, socialArtists);
  assert.equal(
    post,
    "My Newport Folk 2026 schedule:\nFri: Brother Wallace -> Courtney Marie Andrews -> Tiny Habits\n#NewportFolk"
  );
  assert.doesNotMatch(post, /\+\d+ more/);
}

function testIcs() {
  const selected = { [scheduleItems[0].id]: "must" as const };
  const ics = generateIcs(scheduleItems, selected, {
    artistsById,
    stagesById,
    manifest,
    includeAlarm: true
  });

  assert.match(ics, new RegExp(`UID:${scheduleItems[0].id}@newport-folk-planner.local`));
  assert.match(ics, /DTSTART;TZID=America\/New_York:/);
  assert.match(ics, /BEGIN:VALARM/);
  const unfolded = ics.replaceAll("\r\n ", "");
  assert.match(unfolded, /Calendar imports are a snapshot/);
}

function testSpotifyResolution() {
  assert.equal(normalizeArtistName("Ms. Lauryn Hill"), "lauryn hill");
  assert.equal(normalizeArtistName("Tim Bernardes"), "tim bernardes");
  assert.equal(normalizeArtistName("Haley Heynderickx & Max García Conover"), "haley heynderickx max garcia conover");

  assert.equal(
    cleanBillingName("Michael Shannon & Jason Narducy and Friends Play R.E.M."),
    "Michael Shannon & Jason Narducy"
  );
  assert.equal(cleanBillingName("Dawes (acoustic)"), "Dawes");
  assert.equal(cleanBillingName("Madi Diaz feat. Someone"), "Madi Diaz");

  const results = [
    { id: "1", name: "Wednesday Campanella", popularity: 70 },
    { id: "2", name: "Wednesday", popularity: 60 }
  ];
  assert.equal(pickBestArtistMatch(results, "Wednesday")?.id, "2");
  assert.equal(pickBestArtistMatch([], "Wednesday"), undefined);
  assert.equal(pickBestArtistMatch(results, "The Wednesday Band")?.id, "2");

  assert.equal(tracksPerResolvedArtist(1), 10);
  assert.equal(tracksPerResolvedArtist(2), 5);
  assert.equal(tracksPerResolvedArtist(4), 3);
}

async function testServerPlaylistBuilder() {
  const artistMap: ArtistMap = {
    "brandon-flowers": {
      displayName: "Brandon Flowers",
      resolve: [{ name: "The Killers" }],
      skip: false
    },
    "jordan-klepper": {
      displayName: "Jordan Klepper",
      resolve: [],
      skip: true,
      note: "comedian"
    }
  };

  const calls: string[] = [];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.includes("accounts.spotify.com/api/token")) {
      return json({ access_token: "owner-token", expires_in: 3600 });
    }
    if (url.includes("/search")) {
      const params = new URL(url).searchParams;
      const query = decodeURIComponent(params.get("q") ?? "");
      if (params.get("type") === "track") {
        // Mirrors production behavior: 5 items per page regardless of limit.
        const artistName = query.match(/artist:"(.+)"/)?.[1] ?? query;
        const artistId = `id-${artistName.toLowerCase().replace(/[^a-z]/g, "")}`;
        const offset = Number(params.get("offset") ?? 0);
        const pageIndexes = [0, 1, 2, 3, 4].map((i) => offset + i).filter((i) => i < 12);
        return json({
          tracks: {
            items: pageIndexes.map((index) => ({
              uri: `spotify:track:${artistId}-${index}`,
              name: `Track ${index}`,
              popularity: 100 - index,
              artists: [{ id: artistId, name: artistName }]
            }))
          }
        });
      }
      return json({
        artists: { items: [{ id: `id-${query.toLowerCase().replace(/[^a-z]/g, "")}`, name: query, popularity: 80 }] }
      });
    }
    if (url.endsWith("/me/playlists")) {
      return json({ id: "pl1", external_urls: { spotify: "https://open.spotify.com/playlist/pl1" } });
    }
    if (url.includes("/playlists/pl1/items")) return json({ snapshot_id: "snap" });
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await buildPlaylistInOwnerAccount({
    config: { clientId: "cid", clientSecret: "secret", refreshToken: "refresh" },
    artists: [
      { id: "brandon-flowers", name: "Brandon Flowers" },
      { id: "jordan-klepper", name: "Jordan Klepper" },
      { id: "lucy-dacus", name: "Lucy Dacus" }
    ],
    artistMap,
    playlistName: "Test Playlist",
    fetchImpl
  });

  assert.equal(result.playlistUrl, "https://open.spotify.com/playlist/pl1");
  assert.equal(result.totalTracks, 20);
  assert.equal(result.statuses[0].state, "resolved");
  assert.deepEqual(result.statuses[0].resolvedNames, ["The Killers"]);
  assert.equal(result.statuses[1].state, "skipped");
  assert.equal(result.statuses[2].state, "resolved");
  assert.equal(result.statuses[2].trackCount, 10);
  assert.ok(calls.some((call) => call === "POST https://api.spotify.com/v1/me/playlists"));
  assert.ok(calls.some((call) => call.startsWith("POST https://api.spotify.com/v1/playlists/pl1/items")));
  assert.ok(!calls.some((call) => call.includes("top-tracks")), "must not call removed top-tracks endpoint");
}

function ev(type: SurpriseEvidence["type"], weight: number, artistId?: string): SurpriseEvidence {
  return { type, weight, artistId, detail: "x", sources: ["https://example.com"] };
}

function testSurpriseScoring() {
  // The 2016-2023 guest census has a median of 5 identified guests, so a
  // screened candidate in a ~34-strong pool starts near 15%.
  const historicalPrior = deriveHistoricalBaseRate(historicalYears, 34);
  assert.ok(historicalPrior > 0.13 && historicalPrior < 0.17, `history-derived prior is ~15% (got ${historicalPrior})`);

  // Pre-2016 seasons list billed lineups with no guest census. Adding them to
  // the history dataset must not drag the median guest count toward zero and
  // silently move every rumor percentage.
  const withHistoricYears = [
    ...historicalYears,
    ...[1965, 1985, 1995, 2005, 2010, 2015].map((year) => ({
      year,
      cancelled: false,
      appearances: [{ name: "Someone Billed", role: "billed" as const }]
    }))
  ];
  assert.equal(
    deriveHistoricalBaseRate(withHistoricYears, 34),
    historicalPrior,
    "years outside the guest-census window must not change the prior"
  );

  // Same-category clues corroborate modestly instead of behaving as independent events.
  assert.equal(categoryStrength([ev("collaboration", 50)], "collaboration"), 0.5);
  const two = categoryStrength([ev("collaboration", 50), ev("collaboration", 50)], "collaboration");
  assert.equal(two, 0.55, "a second 50 clue closes only 20% of the remaining weighted gap");
  assert.equal(categoryStrength([ev("collaboration", 50)], "shared-band"), 0);

  // A relationship without current availability remains close to the historical
  // prior: the shared-band boost is offset by the unknown-availability penalty.
  const lone = scoreSuspect({ evidence: [ev("shared-band", 95, "lucy-dacus")] });
  assert.ok(
    lone.percent >= 11 && lone.percent <= 18,
    `unrouted band tie stays near the ~14% prior (got ${lone.percent})`
  );
  assert.equal(lone.availabilityKnown, false);

  // Distinct categories corroborate, but do not create an implausible 70% rumor.
  const corroborated = scoreSuspect({
    evidence: [
      ev("shared-band", 95, "lucy-dacus"),
      ev("past-newport", 70),
      ev("collaboration", 60, "lucy-dacus")
    ]
  });
  assert.ok(corroborated.percent > lone.percent, "corroboration raises the score");
  assert.ok(corroborated.percent < 25, "relationships without availability stay capped naturally");

  const routed = scoreSuspect({
    evidence: [
      ev("collaboration", 80, "nathaniel-rateliff"),
      ev("tour-routing", 80),
      ev("public-hint", 70)
    ]
  });
  assert.ok(routed.percent >= 30, "routing, a named vehicle, and a current hint materially raise odds");
  assert.equal(routed.availabilityKnown, true);
  assert.ok(
    routed.categories.some((category) => category.type === "appearance-vehicle" && category.inferred),
    "named & Friends sets create an inferred appearance vehicle"
  );

  const difficultRoute = scoreSuspect({
    evidence: [
      ev("shared-band", 95, "lucy-dacus"),
      ev("past-newport", 70),
      ev("collaboration", 60, "lucy-dacus"),
      ev("schedule-friction", 70)
    ]
  });
  assert.ok(difficultRoute.percent < corroborated.percent, "schedule friction lowers the score");
  assert.ok(difficultRoute.percent > 0, "schedule friction is a penalty, not a hard exclusion");

  const ruledOut = scoreSuspect({
    status: "debunked",
    evidence: [ev("shared-band", 100, "lucy-dacus")]
  });
  assert.equal(ruledOut.percent, 0, "a verified hard conflict overrides positive evidence");
  assert.equal(ruledOut.label, "Ruled out");

  // Labels and ranking.
  assert.equal(likelihoodLabel(65), "Prime suspect");
  assert.equal(likelihoodLabel(40), "Strong lead");
  assert.equal(likelihoodLabel(5), "Cold trail");

  // connectedArtists dedupes to the strongest edge per artist.
  const connections = connectedArtists({
    evidence: [ev("collaboration", 40, "brandi-carlile"), ev("shared-band", 90, "brandi-carlile")]
  });
  assert.equal(connections.length, 1);
  assert.equal(connections[0].type, "shared-band");

  const ranked = rankSuspects([
    { evidence: [ev("public-hint", 20)] },
    { evidence: [ev("shared-band", 95, "lucy-dacus")] },
    { status: "debunked" as const, evidence: [ev("shared-band", 100, "lucy-dacus")] }
  ]);
  assert.ok(ranked[0].score.percent >= ranked[1].score.percent, "ranked descending by score");
  assert.equal(ranked[2].score.percent, 0, "ruled-out suspects rank last");
}

function testHistory() {
  assert.equal(normalizeHistoryName("The Night Sweats"), "night sweats");
  assert.equal(normalizeHistoryName("Nathaniel Rateliff and the Night Sweats"), "nathaniel rateliff and the night sweats");
  assert.equal(normalizeHistoryName("Gillian Welch & David Rawlings"), "gillian welch and david rawlings");

  const roster: Artist[] = [
    { ...artists[0], id: "nathaniel-rateliff", name: "Nathaniel Rateliff" },
    { ...artists[0], id: "father-john-misty", name: "Father John Misty" }
  ];

  assert.equal(
    matchHistoricalArtist("Nathaniel Rateliff and the Night Sweats", roster)?.artistId,
    "nathaniel-rateliff"
  );
  assert.equal(matchHistoricalArtist("Father John Misty", roster)?.artistId, "father-john-misty");
  assert.equal(matchHistoricalArtist("The National", roster), undefined);

  const years: HistoricalYear[] = [
    { year: 2016, cancelled: false, appearances: [{ name: "Father John Misty", role: "billed" }] },
    {
      year: 2021,
      cancelled: false,
      appearances: [
        { name: "Nathaniel Rateliff and the Night Sweats", role: "billed" },
        { name: "Father John Misty", role: "guest", notes: "sat in" }
      ]
    },
    { year: 2020, cancelled: true, appearances: [] }
  ];
  const records = buildHistoryRecords(years, roster);
  assert.equal(records.length, 3, "cancelled year contributes no records");

  const summaries = summarizeHistory(records);
  const misty = getArtistHistory("father-john-misty", summaries);
  assert.ok(misty);
  assert.equal(misty!.totalAppearances, 2);
  assert.equal(misty!.billedCount, 1);
  assert.equal(misty!.guestCount, 1);
  assert.deepEqual(misty!.years, [2016, 2021]);

  const rateliff = getArtistHistory("nathaniel-rateliff", summaries);
  assert.equal(rateliff!.name, "Nathaniel Rateliff", "matched summaries display the 2026 canonical name");

  // A co-billed set counts toward every artist who actually played it, and the
  // original billing is retained so the count stays explainable.
  const coBilled: HistoricalYear[] = [
    { year: 1963, cancelled: false, appearances: [{ name: "Joan Baez", role: "billed" }] },
    { year: 1965, cancelled: false, appearances: [{ name: "Joan Baez with Donovan", role: "billed" }] }
  ];
  const credits = { "Joan Baez with Donovan": ["Joan Baez", "Donovan"] };
  const creditedRecords = buildHistoryRecords(coBilled, [], credits);
  assert.equal(creditedRecords.length, 3, "the co-billing expands into one record per artist");

  const credited = summarizeHistory(creditedRecords);
  const baez = credited.find((s) => s.name === "Joan Baez");
  assert.equal(baez!.totalAppearances, 2, "Joan Baez is credited for her co-billed set");
  assert.deepEqual(baez!.years, [1963, 1965]);
  assert.equal(
    baez!.records.find((r) => r.year === 1965)!.billedAs,
    "Joan Baez with Donovan",
    "the original billing is preserved for display"
  );
  assert.equal(baez!.records.find((r) => r.year === 1963)!.billedAs, undefined, "solo billings need no alias");
  assert.equal(credited.find((s) => s.name === "Donovan")!.totalAppearances, 1);

  // Billings absent from the credits map are untouched.
  assert.equal(buildHistoryRecords(coBilled, [], {}).length, 2);

  // Real dataset sanity checks.
  assert.ok(historicalYears.some((year) => year.year === 2020 && year.cancelled));
  assert.ok(historySummaries.length > 100, "history covers many distinct acts");
  const realMisty = getArtistHistory("father-john-misty", historySummaries);
  assert.ok(realMisty, "Father John Misty should be linked from 2016 history to the 2026 roster");
  assert.ok(realMisty!.years.includes(2016));
}

testConflicts();
testSharePlan();
testSocialPost();
testIcs();
testSpotifyResolution();
function testWeather() {
  assert.equal(describeWeatherCode(0).label, "Clear");
  assert.equal(describeWeatherCode(3).label, "Overcast");
  assert.equal(describeWeatherCode(63).label, "Rain");
  assert.equal(describeWeatherCode(96).label, "Thunderstorms");
  assert.equal(describeWeatherCode(999).label, "Unsettled");

  assert.equal(formatClock("2026-07-24T20:17"), "8:17 PM");
  assert.equal(formatClock("2026-07-24T05:31"), "5:31 AM");
  assert.equal(formatClock(""), "");
  assert.equal(formatHourLabel(13), "1p");
  assert.equal(formatHourLabel(10), "10a");
  assert.equal(formatHourLabel(12), "12p");

  const url = buildOpenMeteoUrl("2026-07-24", "2026-07-26");
  assert.match(url, /api\.open-meteo\.com/);
  assert.match(url, /timezone=America%2FNew_York/);
  assert.match(url, /start_date=2026-07-24&end_date=2026-07-26/);

  // Hours outside the festival window are dropped; parallel arrays zip up.
  const days = normalizeForecast({
    daily: {
      time: ["2026-07-24"],
      weather_code: [61],
      temperature_2m_max: [81.6],
      temperature_2m_min: [67.2],
      precipitation_probability_max: [55],
      precipitation_sum: [0.128],
      wind_speed_10m_max: [12.4],
      uv_index_max: [7.6],
      sunrise: ["2026-07-24T05:31"],
      sunset: ["2026-07-24T20:17"]
    },
    hourly: {
      time: ["2026-07-24T06:00", "2026-07-24T14:00", "2026-07-24T23:00"],
      temperature_2m: [60.2, 79.7, 66.1],
      precipitation_probability: [5, 60, 10],
      weather_code: [0, 61, 2]
    }
  });

  assert.equal(days.length, 1);
  const day = days[0];
  assert.equal(day.high, 82);
  assert.equal(day.low, 67);
  assert.equal(day.precipitationProbability, 55);
  assert.equal(day.uvMax, 8);
  assert.equal(day.hours.length, 1, "only the 2pm hour is inside the festival window");
  assert.equal(day.hours[0].hour, 14);
  assert.equal(day.hours[0].temperature, 80);
  assert.equal(weatherAdvice(day), "Pack a rain layer.");

  // Thunderstorms outrank other advice; a calm day gets none.
  assert.match(weatherAdvice({ ...day, code: 95 }) ?? "", /Thunderstorms/);
  assert.equal(
    weatherAdvice({ ...day, code: 2, precipitationProbability: 10, high: 78, uvMax: 5, windMax: 8 }),
    undefined
  );

  assert.deepEqual(normalizeForecast({}), []);
}

function testBingo() {
  const full = Array.from({ length: 25 }, (_, i) => ({ name: `Artist ${i}` }));
  const card = sanitizeSlots(full);
  assert.equal(card[FREE_POSITION], null, "the center is always free");
  assert.equal(countPicks(card), 24);
  assert.equal(nextEmpty(card), -1);

  const messy = sanitizeSlots([
    { name: "  Big   Thief " },
    { name: "big thief" },
    { id: "not-a-uuid", name: "Dawes" },
    { name: 7 },
    "junk",
    null
  ]);
  assert.deepEqual(messy[0], { name: "Big Thief" });
  assert.equal(messy[1], null, "case-insensitive duplicates are dropped");
  assert.deepEqual(messy[2], { name: "Dawes" }, "a malformed id degrades to a write-in");
  assert.equal(countPicks(messy), 2);
  assert.equal(nextEmpty(messy, 24), 24);
  assert.deepEqual(sanitizeSlots("nope"), emptySlots());

  const shuffled = shuffleSlots(card);
  assert.equal(shuffled.length, 25);
  assert.equal(shuffled[FREE_POSITION], null);
  assert.deepEqual(new Set(shuffled.map((s) => s?.name)), new Set(card.map((s) => s?.name)));

  const edition = { year: 2027, start_date: null, is_cancelled: false };
  assert.equal(isBingoOpen(edition, false, "2026-11-25"), true);
  assert.equal(isBingoOpen(edition, true, "2026-11-25"), false, "the first wave closes bingo");
  assert.equal(isBingoOpen(edition, false, "2027-07-01"), false);
  assert.equal(isBingoOpen({ ...edition, start_date: "2027-07-23" }, false, "2027-07-22"), true);
  assert.equal(isBingoOpen({ ...edition, is_cancelled: true }, false, "2026-11-25"), false);
}

function testLineup() {
  assert.deepEqual(parseLineup("  - Big Thief\r\n\n2) Dawes\n• big  thief\n10,000 Maniacs\n!!!\n100 Gecs"), [
    "Big Thief",
    "Dawes",
    "10,000 Maniacs",
    "100 Gecs"
  ]);

  const archive = [
    { id: "1", name: "The Lumineers", slug: "the-lumineers" },
    { id: "2", name: "Nathaniel Rateliff & The Night Sweats", slug: "nathaniel-rateliff-and-the-night-sweats" },
    { id: "3", name: "Watchhouse", slug: "watchhouse" },
    { id: "4", name: "Peter Rowan", slug: "peter-rowan" }
  ];
  const index = indexArtists(archive);
  assert.equal(index.get("lumineers")?.id, "1", "leading The is ignored on both sides");
  assert.equal(index.get("rowan"), undefined, "no substring matches");
  assert.equal(suggestArtists("Nathaniel Rateliff", archive)[0]?.id, "2");
  assert.equal(suggestArtists("Watchouse", archive)[0]?.id, "3", "typos get a suggestion");
  assert.deepEqual(suggestArtists("Brandi Carlile", archive), []);
}

function testCalendar() {
  assert.equal(firstWeekday(2027, 2, 3), "2027-02-03", "first Wednesday of Feb 2027");
  assert.equal(firstWeekday(2026, 2, 3), "2026-02-04");
  const base = calendarData as CalendarData;
  const [notice, sale, first, fest] = estimateCalendar(base);
  assert.equal(sale.date, "2027-02-03");
  assert.equal(sale.from, "2027-02-01");
  assert.equal(sale.to, "2027-02-05");
  assert.equal(sale.confirmed, false);
  assert.equal(notice.from, "2027-01-21", "13 days ahead at most");
  assert.equal(notice.to, "2027-01-28", "6 days ahead at least");
  assert.equal(first.date, "2027-02-04", "the day after the sale");
  assert.deepEqual([fest.date, fest.to, fest.confirmed], ["2027-07-23", "2027-07-25", true]);

  // A real announcement replaces the estimate, and the first act follows the real sale date.
  const src = { source: "https://example.org", sourceTitle: "Example" };
  const real = estimateCalendar({ ...base, announced: { onsaleAnnounced: null, onsale: { date: "2027-02-10", ...src }, firstAct: null } });
  assert.equal(real[1].confirmed, true);
  assert.equal(real[0].confirmed, true, "once the sale date is out, its announcement has happened");
  assert.equal(real[2].date, "2027-02-11");

  assert.equal(untilText("2027-02-03", "2026-12-01"), "in 9 weeks");
  assert.equal(untilText("2026-12-05", "2026-12-01"), "in 4 days");
  assert.equal(untilText("2026-12-01", "2026-12-01"), "today");
  assert.equal(untilText("2026-11-30", "2026-12-01"), null);
}

function testArtistMerge() {
  assert.equal(duplicateKey("The Avett Brothers"), duplicateKey("Avett Brothers"));
  assert.equal(duplicateKey("Mumford & Sons"), duplicateKey("Mumford and Sons"));
  assert.equal(duplicateKey("Bela Fleck"), duplicateKey("Béla Fleck"));
  assert.equal(duplicateKey("Gillian Welch"), duplicateKey("Gillian Welch."));
  assert.notEqual(duplicateKey("Jason Isbell"), duplicateKey("Jason Isbell & The 400 Unit"));
  const groups = findDuplicates([
    { id: "1", name: "Avett Brothers" },
    { id: "2", name: "The Avett Brothers" },
    { id: "3", name: "Jonny Fritz" },
    { id: "4", name: "Jonny Corndawg" },
    { id: "5", name: "The Band" }
  ]);
  assert.deepEqual(groups.map((g) => g.map((a) => a.id)), [["1", "2"]]);
}

testArtistMerge();
testBingo();
testCalendar();
testLineup();
testSurpriseScoring();
testWeather();
testHistory();
testServerPlaylistBuilder()
  .then(() => console.log("Unit smoke tests passed."))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
