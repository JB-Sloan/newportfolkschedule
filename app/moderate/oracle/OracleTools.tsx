"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  addConfirmation,
  addEvidence,
  addRuling,
  findArtist,
  retractEvidence,
  withdrawConfirmation,
  withdrawRuling,
  type ArtistMatch,
  type ArtistPick,
  type OracleResult
} from "./actions";
import {
  DEFAULT_PERMANENT,
  MAX_DETAIL,
  MAX_EXPLANATION,
  MAX_NOTE,
  MAX_PLACE,
  MAX_SOURCE_TITLE,
  REASONS,
  type Reason
} from "./rules";

const FIELD = "field mt-1 font-normal";
const LABEL = "block text-sm font-bold";
const HINT = "mt-1 block text-xs font-normal text-note";

export type FeatureOption = {
  key: string;
  name: string;
  weight: number;
  description: string | null;
  dataSource: string | null;
};

/** Today in the viewer's zone, for <input type="date">. Filled after mount. */
function localToday(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function ErrorNote({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="flag flag-error">
      {text}
    </p>
  ) : null;
}

function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className={`text-xs font-normal ${value.length > max ? "text-red-800" : "text-note"}`}>
      {value.length}/{max}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Artist picker: exact matches link, near matches need a person (lib/lineup).
// ---------------------------------------------------------------------------

const UNSET = "";
const NEW_PERSON = "new:person";
const NEW_GROUP = "new:group";

type Found = { name: string; match: ArtistMatch | null; suggestions: ArtistMatch[] };

function ArtistPicker({
  id,
  onChange,
  disabled
}: {
  id: string;
  onChange: (pick: ArtistPick | null) => void;
  disabled: boolean;
}) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [choice, setChoice] = useState(UNSET);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(next: string, f: Found) {
    setChoice(next);
    if (next === UNSET) return onChange(null);
    if (next === NEW_PERSON || next === NEW_GROUP) {
      return onChange({ id: null, name: f.name, type: next === NEW_PERSON ? "person" : "group" });
    }
    const a = [f.match, ...f.suggestions].find((x) => x?.id === next);
    onChange(a ? { id: a.id, name: a.name } : null);
  }

  function find() {
    setError(null);
    startTransition(async () => {
      const res = await findArtist({ name: text });
      if (!res.ok) return setError(res.error);
      const f = { name: res.name, match: res.match, suggestions: res.suggestions };
      setFound(f);
      choose(res.match ? res.match.id : UNSET, f);
    });
  }

  const busy = disabled || pending;
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        Artist
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          value={text}
          disabled={busy}
          autoComplete="off"
          maxLength={120}
          placeholder="Name as billed"
          onChange={(e) => {
            setText(e.target.value);
            if (found) {
              setFound(null);
              setChoice(UNSET);
              onChange(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (text.trim()) find();
            }
          }}
          className="field font-normal"
        />
        <button type="button" disabled={busy || !text.trim()} onClick={find} className="btn btn-quiet shrink-0">
          {pending ? "Finding…" : "Find"}
        </button>
      </div>
      {found ? (
        <div className="mt-2">
          <select
            aria-label={`Match for ${found.name}`}
            value={choice}
            disabled={busy}
            onChange={(e) => choose(e.target.value, found)}
            className={`w-full max-w-full border-2 bg-white px-2 py-1.5 text-sm ${choice === UNSET ? "border-red-800" : "border-ink"}`}
          >
            {choice === UNSET ? <option value={UNSET}>Choose a match…</option> : null}
            {found.match ? <option value={found.match.id}>In the archive: {found.match.name}</option> : null}
            {found.suggestions.map((s) => (
              <option key={s.id} value={s.id}>
                Same as {s.name}
              </option>
            ))}
            {found.match ? null : (
              <>
                <option value={NEW_PERSON}>New artist (a person): {found.name}</option>
                <option value={NEW_GROUP}>New artist (a band or group): {found.name}</option>
              </>
            )}
          </select>
          <p className={HINT}>
            {found.match
              ? "Exact match in the archive."
              : found.suggestions.length
                ? "No exact match. Pick the artist it refers to, or add them as new."
                : "Not in the archive. Saving adds them."}
          </p>
        </div>
      ) : null}
      <ErrorNote text={error} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared source fields
// ---------------------------------------------------------------------------

type Source = { sourceUrl: string; sourceTitle: string; checkedOn: string };

function SourceFields({ prefix, value, set, disabled }: { prefix: string; value: Source; set: (s: Source) => void; disabled: boolean }) {
  return (
    <>
      <label className={LABEL}>
        Source link (required)
        <input
          type="url"
          required
          disabled={disabled}
          value={value.sourceUrl}
          onChange={(e) => set({ ...value, sourceUrl: e.target.value })}
          placeholder="https://…"
          className={FIELD}
        />
      </label>
      <label className={LABEL}>
        Source title
        <input
          disabled={disabled}
          value={value.sourceTitle}
          maxLength={MAX_SOURCE_TITLE}
          onChange={(e) => set({ ...value, sourceTitle: e.target.value })}
          placeholder="Headline — Publication"
          className={FIELD}
        />
      </label>
      <label className={LABEL} htmlFor={`${prefix}-checked`}>
        Checked on
        <input
          id={`${prefix}-checked`}
          type="date"
          required
          disabled={disabled}
          value={value.checkedOn}
          onChange={(e) => set({ ...value, checkedOn: e.target.value })}
          className={FIELD}
        />
        <span className={HINT}>The day you read the source. Defaults to today.</span>
      </label>
    </>
  );
}

const emptySource = (): Source => ({ sourceUrl: "", sourceTitle: "", checkedOn: "" });

const DETAIL_EXAMPLE: Record<Reason, string> = {
  tour_conflict: "Headlining the X Tour all three days of Newport weekend: Atlanta Jul 23, Richmond Jul 24, Charlotte Jul 25, 2027.",
  deceased: "Died April 7, 2020, aged 73.",
  retired: "Announced retirement from touring after a farewell show on May 2, 2026.",
  disbanded: "Announced the band's breakup on March 3, 2026.",
  hiatus: "Announced an indefinite break from touring through 2027.",
  other: "Co-founder died in 2026, so the duo cannot return under this name."
};

// ---------------------------------------------------------------------------
// Confirmations: sourced statements that an artist will play (0026)
// ---------------------------------------------------------------------------

export function ConfirmationForm({ year }: { year: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [artist, setArtist] = useState<ArtistPick | null>(null);
  const [detail, setDetail] = useState("");
  const [statementDate, setStatementDate] = useState("");
  const [source, setSource] = useState<Source>(emptySource);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) setSource((s) => (s.checkedOn ? s : { ...s, checkedOn: localToday() }));
  }, [open]);

  if (!open) {
    return (
      <div className="space-y-2">
        {saved ? (
          <p role="status" className="flag flag-ink">
            {saved}
          </p>
        ) : null}
        <button type="button" onClick={() => (setSaved(null), setOpen(true))} className="btn">
          Add a confirmation
        </button>
      </div>
    );
  }

  return (
    <section aria-label="New confirmation" className="bg-white p-4">
      <h3 className="mb-3 text-lg font-black">New confirmation for {year}</h3>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (!artist) return setError("Find and choose an artist first.");
          const name = artist.name;
          startTransition(async () => {
            const res = await addConfirmation({ artist, detail, statementDate, ...source });
            if (!res.ok) return setError(res.error);
            setArtist(null);
            setDetail("");
            setStatementDate("");
            setSource({ ...emptySource(), checkedOn: localToday() });
            setOpen(false);
            setSaved(
              `Confirmed ${name}. The board shows them as a lock now; rank catches up at the next weekly run.` +
                (res.staleRuling ? ` ${name} is still on the ruled-out register: withdraw that ruling below.` : "")
            );
            router.refresh();
          });
        }}
      >
        <div className="flag text-sm">
          <p className="font-bold">What counts</p>
          <p className="mt-1">
            A public, sourced statement that the artist will play {year}: their own post or interview, or Newport&apos;s
            official channels. Rumors, fan sightings and &ldquo;would love to&rdquo; don&apos;t count. Artists announced in
            a wave are locks already and need no row here.
          </p>
        </div>

        <ArtistPicker id="confirmation-artist" onChange={setArtist} disabled={pending} />

        <label className={LABEL}>
          <span className="flex items-baseline justify-between gap-2">
            Detail (public, one sentence) <Counter value={detail} max={MAX_DETAIL} />
          </span>
          <textarea
            required
            rows={2}
            disabled={pending}
            value={detail}
            maxLength={MAX_DETAIL}
            onChange={(e) => setDetail(e.target.value)}
            placeholder={`Said on Instagram that they'll play Newport Folk ${year}.`}
            className={FIELD}
          />
        </label>

        <label className={LABEL}>
          Date of the statement
          <input
            type="date"
            disabled={pending}
            value={statementDate}
            onChange={(e) => setStatementDate(e.target.value)}
            className={FIELD}
          />
          <span className={HINT}>When the artist or Newport said it. Optional; the checked date is used if blank.</span>
        </label>

        <SourceFields prefix="confirmation" value={source} set={setSource} disabled={pending} />

        <ErrorNote text={error} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="btn">
            {pending ? "Saving…" : "Confirm"}
          </button>
          <button type="button" disabled={pending} onClick={() => setOpen(false)} className="btn btn-quiet">
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Ruled-out register
// ---------------------------------------------------------------------------

export function RulingForm({ year, weekend }: { year: number; weekend: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [artist, setArtist] = useState<ArtistPick | null>(null);
  const [reason, setReason] = useState<Reason>("tour_conflict");
  const [permanent, setPermanent] = useState(false);
  const [detail, setDetail] = useState("");
  const [conflictDate, setConflictDate] = useState("");
  const [conflictPlace, setConflictPlace] = useState("");
  const [source, setSource] = useState<Source>(emptySource);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) setSource((s) => (s.checkedOn ? s : { ...s, checkedOn: localToday() }));
  }, [open]);

  const tour = reason === "tour_conflict";
  const scopeLocked = reason === "tour_conflict" || reason === "deceased";

  function reset() {
    setArtist(null);
    setReason("tour_conflict");
    setPermanent(false);
    setDetail("");
    setConflictDate("");
    setConflictPlace("");
    setSource({ ...emptySource(), checkedOn: localToday() });
  }

  if (!open) {
    return (
      <div className="space-y-2">
        {saved ? (
          <p role="status" className="flag flag-ink">
            {saved}
          </p>
        ) : null}
        <button type="button" onClick={() => (setSaved(null), setOpen(true))} className="btn">
          Add a ruling
        </button>
      </div>
    );
  }

  return (
    <section aria-label="New ruling" className="bg-white p-4">
      <h3 className="mb-3 text-lg font-black">New ruling</h3>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (!artist) return setError("Find and choose an artist first.");
          const name = artist.name;
          startTransition(async () => {
            const res = await addRuling({ artist, reason, permanent, detail, conflictDate, conflictPlace, ...source });
            if (!res.ok) return setError(res.error);
            reset();
            setOpen(false);
            setSaved(`Ruled out ${name}. The board hides them now; rank and score catch up at the next weekly run.`);
            router.refresh();
          });
        }}
      >
        <ArtistPicker id="ruling-artist" onChange={setArtist} disabled={pending} />

        <label className={LABEL}>
          Reason
          <select
            value={reason}
            disabled={pending}
            onChange={(e) => {
              const r = e.target.value as Reason;
              setReason(r);
              setPermanent(DEFAULT_PERMANENT[r]);
            }}
            className={FIELD}
          >
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>

        {tour ? (
          <div className="flag text-sm">
            <p className="font-bold">Tour-conflict policy</p>
            <p className="mt-1">
              Rule an artist out only when the booking makes the whole weekend impractical: all three days elsewhere, or
              overseas. One domestic date, such as a Saturday opening slot, is not a ruling.
              {weekend ? ` Festival weekend is ${weekend}.` : ""}
            </p>
          </div>
        ) : null}

        <fieldset>
          <legend className={LABEL}>Applies to</legend>
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <label className="inline-flex items-center gap-2">
              <input
                type="radio"
                name="ruling-scope"
                checked={!permanent}
                disabled={pending || reason === "deceased"}
                onChange={() => setPermanent(false)}
              />
              {year} only
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="radio"
                name="ruling-scope"
                checked={permanent}
                disabled={pending || reason === "tour_conflict"}
                onChange={() => setPermanent(true)}
              />
              Permanent (every future edition)
            </label>
          </div>
          {scopeLocked ? (
            <p className={HINT}>
              {reason === "deceased" ? "A death is always permanent." : `A tour conflict applies to ${year} only.`}
            </p>
          ) : null}
        </fieldset>

        <label className={LABEL}>
          <span className="flex items-baseline justify-between gap-2">
            Detail (public, one sentence) <Counter value={detail} max={MAX_DETAIL} />
          </span>
          <textarea
            required
            rows={2}
            disabled={pending}
            value={detail}
            maxLength={MAX_DETAIL}
            onChange={(e) => setDetail(e.target.value)}
            placeholder={DETAIL_EXAMPLE[reason]}
            className={FIELD}
          />
        </label>

        {tour ? (
          <div className="grid gap-3 sm:grid-cols-[11rem_1fr]">
            <label className={LABEL}>
              Competing date
              <input
                type="date"
                required
                disabled={pending}
                value={conflictDate}
                onChange={(e) => setConflictDate(e.target.value)}
                className={FIELD}
              />
            </label>
            <label className={LABEL}>
              Where
              <input
                required
                disabled={pending}
                value={conflictPlace}
                maxLength={MAX_PLACE}
                onChange={(e) => setConflictPlace(e.target.value)}
                placeholder="Wembley Stadium, London"
                className={FIELD}
              />
            </label>
          </div>
        ) : null}

        <SourceFields prefix="ruling" value={source} set={setSource} disabled={pending} />

        <ErrorNote text={error} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="btn">
            {pending ? "Saving…" : "Rule out"}
          </button>
          <button type="button" disabled={pending} onClick={() => setOpen(false)} className="btn btn-quiet">
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Withdraw / retract: a note is required, nothing is deleted.
// ---------------------------------------------------------------------------

function CloseOut({
  label,
  busyLabel,
  prompt,
  placeholder,
  run
}: {
  label: string;
  busyLabel: string;
  prompt: string;
  placeholder: string;
  run: (note: string) => Promise<OracleResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-bold underline">
        {label}
      </button>
    );
  }
  return (
    <form
      className="flag mt-3 w-full space-y-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const res = await run(note);
          if (!res.ok) return setError(res.error);
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <label className={LABEL}>
        <span className="flex items-baseline justify-between gap-2">
          {prompt} <Counter value={note} max={MAX_NOTE} />
        </span>
        <textarea
          required
          rows={2}
          autoFocus
          disabled={pending}
          value={note}
          maxLength={MAX_NOTE}
          onChange={(e) => setNote(e.target.value)}
          placeholder={placeholder}
          className={FIELD}
        />
      </label>
      <ErrorNote text={error} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending || !note.trim()} className="btn btn-danger">
          {pending ? busyLabel : label}
        </button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className="btn btn-quiet">
          Keep it
        </button>
      </div>
    </form>
  );
}

export function WithdrawRuling({ id }: { id: string }) {
  return (
    <CloseOut
      label="Withdraw"
      busyLabel="Withdrawing…"
      prompt="Why is it withdrawn?"
      placeholder="Tour date cancelled / reunion announced, with a link if there is one"
      run={(note) => withdrawRuling({ id, note })}
    />
  );
}

export function WithdrawConfirmation({ id }: { id: string }) {
  return (
    <CloseOut
      label="Withdraw"
      busyLabel="Withdrawing…"
      prompt="Why is it withdrawn?"
      placeholder="Artist pulled out / statement was about another festival"
      run={(note) => withdrawConfirmation({ id, note })}
    />
  );
}

export function RetractEvidence({ id }: { id: string }) {
  return (
    <CloseOut
      label="Retract"
      busyLabel="Retracting…"
      prompt="Why is it retracted?"
      placeholder="Wrong artist / release date moved / source corrected"
      run={(note) => retractEvidence({ id, note })}
    />
  );
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

/** Strength conventions so far (0025 header). Shown beside the strength field. */
const STRENGTH_HINTS: Record<string, string[]> = {
  F04_album_cycle: [
    "Album or double album 0–9 months before the festival: 1.0",
    "9–12 months before: 0.5",
    "Live album: half of the above",
    "EP: 0.6 of the above (an EP 10 months out = 0.3)"
  ],
  F13_festival_circuit: ["Booked for a related festival the same summer: 1.0"],
  F24_unfinished_business: ["Booked or announced for Newport, then didn't play it: 1.0"]
};
const GENERAL_HINT = [
  "1.0 = the signal at full strength; scale down for weaker or partial versions.",
  "Several rows for one artist and feature combine: the strongest counts in full, each extra row closes 20% of what's left."
];

export function EvidenceForm({ features, year }: { features: FeatureOption[]; year: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [artist, setArtist] = useState<ArtistPick | null>(null);
  const [featureKey, setFeatureKey] = useState(features[0]?.key ?? "");
  const [strength, setStrength] = useState("1");
  const [explanation, setExplanation] = useState("");
  const [observedOn, setObservedOn] = useState("");
  const [source, setSource] = useState<Source>(emptySource);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) setSource((s) => (s.checkedOn ? s : { ...s, checkedOn: localToday() }));
  }, [open]);

  const feature = features.find((f) => f.key === featureKey);
  const hints = STRENGTH_HINTS[featureKey] ?? [];

  if (!open) {
    return (
      <div className="space-y-2">
        {saved ? (
          <p role="status" className="flag flag-ink">
            {saved}
          </p>
        ) : null}
        <button type="button" onClick={() => (setSaved(null), setOpen(true))} className="btn">
          Add evidence
        </button>
      </div>
    );
  }

  return (
    <section aria-label="New evidence" className="bg-white p-4">
      <h3 className="mb-3 text-lg font-black">New evidence for {year}</h3>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (!artist) return setError("Find and choose an artist first.");
          const name = artist.name;
          const label = feature?.name ?? featureKey;
          startTransition(async () => {
            const res = await addEvidence({
              artist,
              featureKey,
              strength: Number(strength),
              explanation,
              observedOn,
              ...source
            });
            if (!res.ok) return setError(res.error);
            setArtist(null);
            setExplanation("");
            setObservedOn("");
            setStrength("1");
            setSource({ ...emptySource(), checkedOn: localToday() });
            setOpen(false);
            setSaved(`Logged ${label} for ${name}. It reaches the score at the next Monday run.`);
            router.refresh();
          });
        }}
      >
        <ArtistPicker id="evidence-artist" onChange={setArtist} disabled={pending} />

        <label className={LABEL}>
          Feature
          <select value={featureKey} disabled={pending} onChange={(e) => setFeatureKey(e.target.value)} className={FIELD}>
            {features.map((f) => (
              <option key={f.key} value={f.key}>
                {f.key.slice(0, 3)} {f.name} · weight {f.weight}
              </option>
            ))}
          </select>
          {feature?.description ? <span className={HINT}>{feature.description}</span> : null}
        </label>

        <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
          <label className={LABEL}>
            Strength (0–1)
            <input
              type="number"
              required
              min={0.0001}
              max={1}
              step="any"
              inputMode="decimal"
              disabled={pending}
              value={strength}
              onChange={(e) => setStrength(e.target.value)}
              className={FIELD}
            />
          </label>
          <div className="text-xs text-note sm:pt-6">
            <ul className="list-disc space-y-0.5 pl-4">
              {[...hints, ...GENERAL_HINT].map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
        </div>

        <label className={LABEL}>
          <span className="flex items-baseline justify-between gap-2">
            Explanation (public) <Counter value={explanation} max={MAX_EXPLANATION} />
          </span>
          <textarea
            required
            rows={2}
            disabled={pending}
            value={explanation}
            maxLength={MAX_EXPLANATION}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder='Album "Title" out Sep 25, 2026 (10 months before the festival: half)'
            className={FIELD}
          />
        </label>

        <label className={LABEL}>
          Date of the fact
          <input
            type="date"
            disabled={pending}
            value={observedOn}
            onChange={(e) => setObservedOn(e.target.value)}
            className={FIELD}
          />
          <span className={HINT}>Release date, show date or post date. Optional but useful.</span>
        </label>

        <SourceFields prefix="evidence" value={source} set={setSource} disabled={pending} />

        <ErrorNote text={error} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="btn">
            {pending ? "Saving…" : "Add evidence"}
          </button>
          <button type="button" disabled={pending} onClick={() => setOpen(false)} className="btn btn-quiet">
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
