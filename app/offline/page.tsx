import type { Metadata } from "next";
import Link from "next/link";
import { PressShell } from "@/components/PressShell";

export const metadata: Metadata = {
  title: "Offline",
  robots: { index: false, follow: true }
};

export default function OfflinePage() {
  return (
    <PressShell auth={false} narrow>
      <h1>You’re offline</h1>
      <p className="lede mt-5">
        If you saved the planner for offline use, your schedule and picks are still here. Spotify links and the archive
        need a connection.
      </p>
      <Link className="btn mt-8" href="/">
        Open saved planner
      </Link>
    </PressShell>
  );
}
