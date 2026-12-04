"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MAX_WISH, WISH_STATUS_LABEL, WISH_STATUSES, WISH_TYPE, WISH_TYPES, type WishStatus, type WishType } from "@/lib/wishlist";
import { addWish, removeWish, setWishStatus, toggleVote } from "./actions";

export function AddWish({ initialType }: { initialType: WishType }) {
  const router = useRouter();
  const [type, setType] = useState<WishType>(initialType);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-3 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        setAdded(false);
        startTransition(async () => {
          const res = await addWish({ type, title });
          if (!res.ok) return setError(res.error);
          setTitle("");
          setAdded(true);
          router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="text-sm font-bold">Add a wish</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WISH_TYPES.map((t) => (
            <label key={t} className="chip" data-on={type === t}>
              <input
                type="radio"
                name="wish-type"
                value={t}
                checked={type === t}
                onChange={() => setType(t)}
                className="sr-only"
              />
              {WISH_TYPE[t].label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-note">{WISH_TYPE[type].hint}.</p>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <input
          className="field min-w-0 flex-1"
          value={title}
          maxLength={MAX_WISH}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={WISH_TYPE[type].placeholder}
          aria-label="Your wish"
          required
        />
        <button type="submit" className="btn" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="flag flag-error">
          {error}
        </p>
      ) : null}
      {added ? <p className="text-sm">Added, with your vote.</p> : null}
    </form>
  );
}

export function VoteButton({
  wishId,
  score,
  voted,
  signedIn
}: {
  wishId: string;
  score: number;
  voted: boolean;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState({ score, voted });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!signedIn) {
    return (
      <span className="vote" title="Sign in to vote">
        <span aria-hidden="true">▲</span> {score}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        className={state.voted ? "vote vote-on" : "vote"}
        aria-pressed={state.voted}
        aria-label={state.voted ? `Remove your vote (${state.score} votes)` : `Vote for this (${state.score} votes)`}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            // Show the change at once; the server's count replaces it.
            setState((s) => ({ voted: !s.voted, score: s.score + (s.voted ? -1 : 1) }));
            const res = await toggleVote({ wishId });
            if (!res.ok) {
              setState({ score, voted });
              setError(res.error);
              return;
            }
            setState({ voted: res.voted, score: res.score });
            router.refresh();
          })
        }
      >
        <span aria-hidden="true">▲</span> {state.score}
      </button>
      {error ? (
        <span role="alert" className="mt-1 text-sm text-red-800">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function WishControls({
  wishId,
  status,
  isModerator,
  isAuthor
}: {
  wishId: string;
  status: WishStatus;
  isModerator: boolean;
  isAuthor: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!isModerator && !isAuthor) return null;

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    startTransition(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) setError(res.error);
      else router.refresh();
    });

  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {isModerator ? (
        <select
          className="border border-current bg-transparent px-1 py-0.5"
          value={status}
          disabled={pending}
          aria-label="Wish status"
          onChange={(e) => run(() => setWishStatus({ wishId, status: e.target.value as WishStatus }))}
        >
          {WISH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {WISH_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      ) : null}
      {armed ? (
        <>
          <button type="button" className="font-bold underline" disabled={pending} onClick={() => run(() => removeWish({ wishId }))}>
            {isModerator ? "Yes, hide it" : "Yes, remove it"}
          </button>
          <button type="button" className="underline" onClick={() => setArmed(false)}>
            Keep
          </button>
        </>
      ) : (
        <button type="button" className="underline" onClick={() => setArmed(true)}>
          {isModerator ? "Hide" : "Remove"}
        </button>
      )}
      {error ? (
        <span role="alert" className="text-red-800">
          {error}
        </span>
      ) : null}
    </span>
  );
}
