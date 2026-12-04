"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ALIAS_LABEL, ALIAS_TYPES, COUNT_LABEL, type AliasType } from "@/lib/artist-merge";
import { mergeArtists, previewMerge, searchArtists, type ArtistPick, type MergeCounts } from "./actions";

function ArtistSearch({
  label,
  value,
  onChange,
  exclude
}: {
  label: string;
  value: ArtistPick | null;
  onChange: (a: ArtistPick | null) => void;
  exclude?: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ArtistPick[]>([]);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (value || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const res = await searchArtists({ q });
      if (n !== seq.current) return;
      if (res.ok) {
        setResults(res.artists);
        setError(null);
      } else setError(res.error);
    }, 200);
    return () => clearTimeout(t);
  }, [q, value]);

  if (value) {
    return (
      <div>
        <p className="text-sm font-bold">{label}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
          <Link href={`/artist/${value.slug}`} className="font-black underline" target="_blank">
            {value.name}
          </Link>
          <button type="button" className="text-sm underline" onClick={() => onChange(null)}>
            Change
          </button>
        </p>
      </div>
    );
  }

  return (
    <label className="block text-sm font-bold">
      {label}
      <input
        className="field mt-1 font-normal"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name"
        autoComplete="off"
      />
      {error ? <span className="flag flag-error mt-1 block">{error}</span> : null}
      {results.length ? (
        <ul className="mt-1 bg-white font-normal">
          {results
            .filter((a) => a.id !== exclude)
            .map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left hover:underline"
                  onClick={() => {
                    onChange(a);
                    setQ("");
                  }}
                >
                  {a.name} <span className="text-note">/{a.slug}</span>
                </button>
              </li>
            ))}
        </ul>
      ) : null}
    </label>
  );
}

export function MergeTool({ groups, moreGroups }: { groups: ArtistPick[][]; moreGroups: number }) {
  const router = useRouter();
  const [from, setFrom] = useState<ArtistPick | null>(null);
  const [into, setInto] = useState<ArtistPick | null>(null);
  const [counts, setCounts] = useState<MergeCounts | null>(null);
  const [aliasType, setAliasType] = useState<AliasType>("former_name");
  const [note, setNote] = useState("");
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [merged, setMerged] = useState<{ name: string; slug: string; from: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCounts(null);
    setArmed(false);
    setError(null);
    if (!from || !into) return;
    let live = true;
    previewMerge({ fromId: from.id, intoId: into.id }).then((res) => {
      if (!live) return;
      if (res.ok) setCounts(res.counts);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [from, into]);

  const pick = (a: ArtistPick, b: ArtistPick) => {
    setMerged(null);
    setFrom(a);
    setInto(b);
    panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const moved = counts ? COUNT_LABEL.filter(([k]) => (counts[k] ?? 0) > 0) : [];
  const blocked = (counts?.bingo_clashes ?? 0) > 0;

  return (
    <>
      <div ref={panel} className="mt-6 scroll-mt-4 space-y-4 bg-white p-4">
        {merged ? (
          <p className="flag flag-ink">
            Merged {merged.from} into{" "}
            <Link href={`/artist/${merged.slug}`} className="font-bold underline">
              {merged.name}
            </Link>
            .
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <ArtistSearch label="Merge away (deleted)" value={from} onChange={setFrom} exclude={into?.id} />
          <ArtistSearch label="Keep" value={into} onChange={setInto} exclude={from?.id} />
        </div>
        {from && into ? (
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              setFrom(into);
              setInto(from);
            }}
          >
            Swap: keep {from.name} instead
          </button>
        ) : null}

        {error ? (
          <p role="alert" className="flag flag-error">
            {error}
          </p>
        ) : null}

        {from && into && counts ? (
          <>
            <div>
              <p className="text-sm font-bold">What moves to {into.name}</p>
              {moved.length ? (
                <ul className="mt-1 text-sm">
                  {moved.map(([k, label]) => (
                    <li key={k}>
                      {counts[k]} {label}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-note">Nothing points at {from.name}; only the name moves.</p>
              )}
              {blocked ? (
                <p className="flag flag-error mt-2">
                  A bingo card has both artists, so the merge would give it the same pick twice. Sort that card out
                  first.
                </p>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold">
                “{from.name}” is {into.name}&apos;s
                <select
                  className="field mt-1 font-normal"
                  value={aliasType}
                  onChange={(e) => setAliasType(e.target.value as AliasType)}
                >
                  {ALIAS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ALIAS_LABEL[t].toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-bold">
                Note (optional)
                <input
                  className="field mt-1 font-normal"
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Why these are the same artist"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {armed ? (
                <>
                  <button
                    type="button"
                    className="btn"
                    disabled={pending || blocked}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await mergeArtists({ fromId: from.id, intoId: into.id, aliasType, note });
                        if (!res.ok) {
                          setError(res.error);
                          setArmed(false);
                          return;
                        }
                        setMerged({ name: into.name, slug: res.slug, from: from.name });
                        setFrom(null);
                        setInto(null);
                        setNote("");
                        router.refresh();
                      })
                    }
                  >
                    {pending ? "Merging…" : `Yes, delete ${from.name}`}
                  </button>
                  <button type="button" className="btn btn-quiet" disabled={pending} onClick={() => setArmed(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="btn" disabled={blocked} onClick={() => setArmed(true)}>
                  Merge {from.name} into {into.name}
                </button>
              )}
            </div>
          </>
        ) : from && into && !error ? (
          <p className="text-sm text-note">Counting what would move…</p>
        ) : null}
      </div>

      <h2 className="mt-12">Possible duplicates</h2>
      <p className="mt-2 text-sm text-note">
        Names that match once case, accents, punctuation, “&amp;” and a leading “The” are ignored. Renamed acts won&apos;t
        show up here; search for them above.
      </p>
      {groups.length ? (
        <ul className="mt-4 space-y-2">
          {groups.map((g) => (
            <li key={g.map((a) => a.id).join()} className="flex flex-wrap items-baseline justify-between gap-2 bg-white p-3">
              <span>
                {g.map((a, i) => (
                  <span key={a.id}>
                    {i ? " · " : ""}
                    <Link href={`/artist/${a.slug}`} className="font-bold underline" target="_blank">
                      {a.name}
                    </Link>{" "}
                    <span className="text-sm text-note">/{a.slug}</span>
                  </span>
                ))}
              </span>
              <button type="button" className="btn btn-quiet" onClick={() => pick(g[0], g[1])}>
                Review
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-note">No likely duplicates found.</p>
      )}
      {moreGroups ? <p className="mt-2 text-sm text-note">And {moreGroups} more. Merge some to see the rest.</p> : null}
    </>
  );
}
