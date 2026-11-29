"use client";

import { useState, useTransition } from "react";
import { addSitIn, type GuestRole } from "./actions";

const ROLE_OPTIONS: { value: GuestRole; label: string }[] = [
  { value: "sit_in", label: "Sit-in (played an instrument)" },
  { value: "guest_vocal", label: "Guest vocal" },
  { value: "surprise_guest", label: "Surprise guest" }
];

/**
 * Submit a guest/sit-in on a set. New submissions are pending review, so the
 * page revalidates and shows them with a "pending" badge; they only join the
 * public sit-in graph once a moderator confirms.
 */
export function AddSitInForm({ setId, year, setSlug }: { setId: string; year: number; setSlug: string }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<GuestRole>("sit_in");
  const [instruments, setInstruments] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const value = name.trim();
    if (!value) {
      setError("Enter the guest's name.");
      return;
    }
    startTransition(async () => {
      const res = await addSitIn({ setId, year, setSlug, guestName: value, role, instruments, sourceUrl });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setJustAdded(value);
      setName("");
      setInstruments("");
      setRole("sit_in");
      setSourceUrl("");
    });
  }

  return (
    <form onSubmit={submit} className="mt-6">
      <p className="font-bold">Add a guest / sit-in</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setJustAdded(null);
          }}
          placeholder="Guest artist name"
          className="field min-w-0 flex-1 basis-48"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as GuestRole)}
          className="field !w-auto max-w-full"
        >
          {ROLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <input
        value={instruments}
        onChange={(e) => setInstruments(e.target.value)}
        placeholder="Instruments (optional, comma-separated)"
        className="field mt-2"
      />
      <input
        type="url"
        value={sourceUrl}
        onChange={(e) => setSourceUrl(e.target.value)}
        placeholder="Source link (optional)"
        className="field mt-2"
      />
      <div className="mt-2 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="btn"
        >
          {pending ? "Submitting…" : "Submit sit-in"}
        </button>
        <span className="note text-sm">Pending review before it joins the sit-in graph.</span>
      </div>
      {error ? <p className="flag flag-error mt-2">{error}</p> : null}
      {justAdded ? <p className="flag flag-ink mt-2">Submitted “{justAdded}.” Thanks! It’s waiting for review.</p> : null}
    </form>
  );
}
