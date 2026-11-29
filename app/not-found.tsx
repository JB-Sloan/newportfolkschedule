import Link from "next/link";
import { PressShell } from "@/components/PressShell";

export default function NotFound() {
  return (
    <PressShell auth={false} narrow>
      <h1>Not in the archive</h1>
      <p className="lede mt-5">There&apos;s no page at this address. It may have moved, or the link may be mistyped.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link className="btn" href="/archive">
          Browse every year
        </Link>
        <Link className="btn btn-quiet" href="/search">
          Search artists
        </Link>
      </div>
    </PressShell>
  );
}
