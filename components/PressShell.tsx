import Link from "next/link";
import { AuthStatus } from "@/components/AuthStatus";

const NAV = [
  { href: "/oracle", label: "Oracle" },
  { href: "/news", label: "News" },
  { href: "/archive", label: "Archive" },
  { href: "/setlists", label: "Setlists" },
  { href: "/sit-ins", label: "Sit-ins" },
  { href: "/wishlists", label: "Wishlists" },
  { href: "/bingo", label: "Bingo" },
  { href: "/", label: "Planner" }
];

/**
 * Page frame for the two-ink look (app/press.css). `decade` sets the page's
 * ink. Pages that must stay static for offline use pass `auth={false}`, since
 * the sign-in lookup would make them dynamic.
 */
export function PressShell({
  current,
  decade = 2020,
  auth = true,
  narrow = false,
  children
}: {
  current?: string;
  decade?: number;
  auth?: boolean;
  narrow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="press" data-decade={decade}>
      <header className="press-bar">
        <div className="press-wrap">
          <Link href="/" className="name">
            We&apos;re weird for this festival
          </Link>
          <nav aria-label="Site">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={n.href === current ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </nav>
          {auth ? (
            <div className="auth">
              <AuthStatus />
            </div>
          ) : null}
        </div>
      </header>
      <main className="press-wrap" style={{ paddingBlock: "clamp(1.75rem, 5vw, 3.5rem) 4rem" }}>
        {narrow ? <div style={{ maxWidth: "46rem" }}>{children}</div> : children}
      </main>
      <footer className="press-wrap">
        <p className="press-foot">
          A fan project, not affiliated with or endorsed by Newport Festivals Foundation.{" "}
          <Link href="/about" className="underline">
            About this site
          </Link>
        </p>
      </footer>
    </div>
  );
}

/** The decade whose ink a year prints in. */
export const decadeOf = (year: number) => Math.floor(year / 10) * 10;
