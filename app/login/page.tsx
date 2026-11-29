"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Sign-in for the community platform: passwordless magic link over Resend
 * SMTP (E0-04). The link lands on /auth/callback to exchange the code for a
 * session. Reading the archive stays open to everyone.
 */
export default function LoginPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    // Carried in a cookie because emailRedirectTo must match the auth allowlist exactly.
    const next = new URLSearchParams(window.location.search).get("next");
    if (next && /^\/(?!\/)/.test(next)) {
      document.cookie = `login_next=${encodeURIComponent(next)}; path=/; max-age=3600; samesite=lax`;
    }
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <div style={{ maxWidth: "26rem" }}>
      <h1>Sign in</h1>
      <p className="lede mt-5">To add setlists, sit-ins and corrections, or to lock a bingo card. Reading is open to everyone.</p>

      {sent ? (
        <div className="flag flag-ink mt-8">
          Check <strong>{email}</strong> for a sign-in link. Open it in this browser to finish.
          <button onClick={() => setSent(false)} className="mt-2 block font-bold underline">
            Use a different email
          </button>
        </div>
      ) : (
        <form onSubmit={sendMagicLink} className="mt-8 space-y-4">
          <label className="block">
            <span className="font-bold">Email</span>
            <input
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="field mt-1"
            />
          </label>
          <button type="submit" disabled={busy} className="btn w-full">
            {busy ? "Sending…" : "Email me a sign-in link"}
          </button>
        </form>
      )}

      {error ? <p className="flag flag-error mt-4">{error}</p> : null}

      <p className="liner note mt-8 text-sm">
        We use your email only to sign you in and credit your contributions.
      </p>
    </div>
  );
}
