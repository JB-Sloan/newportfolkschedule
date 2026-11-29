"use client";

import { useState, useTransition } from "react";
import { addSong } from "./actions";

/**
 * Inline setlist contributor: a signed-in user adds a song to this set. On
 * success the server action revalidates the page, so the new entry appears in
 * the list above without a manual refresh.
 */
export function AddSongForm({ setId, year, setSlug }: { setId: string; year: number; setSlug: string }) {
  const [title, setTitle] = useState("");
  const [isCover, setIsCover] = useState(false);
  const [isEncore, setIsEncore] = useState(false);
  const [sourceUrl, setSourceUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const value = title.trim();
    if (!value) {
      setError("Enter a song title.");
      return;
    }
    startTransition(async () => {
      const res = await addSong({ setId, year, setSlug, title: value, isCover, isEncore, sourceUrl });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setJustAdded(value);
      setTitle("");
      setIsCover(false);
      setIsEncore(false);
      setSourceUrl("");
    });
  }

  return (
    <form onSubmit={submit} className="mt-6">
      <p className="font-bold">Add a song</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setJustAdded(null);
          }}
          placeholder="Song title"
          className="field min-w-0 flex-1 basis-48"
        />
        <button
          type="submit"
          disabled={pending}
          className="btn"
        >
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={isCover} onChange={(e) => setIsCover(e.target.checked)} />
          Cover
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={isEncore} onChange={(e) => setIsEncore(e.target.checked)} />
          Encore
        </label>
      </div>
      <input
        type="url"
        value={sourceUrl}
        onChange={(e) => setSourceUrl(e.target.value)}
        placeholder="Source link (optional)"
        className="field mt-2"
      />
      {error ? <p className="flag flag-error mt-2">{error}</p> : null}
      {justAdded ? <p className="flag flag-ink mt-2">Added “{justAdded}.” Thanks!</p> : null}
    </form>
  );
}
