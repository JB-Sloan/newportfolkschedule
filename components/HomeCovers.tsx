const INK = "#151715";

/** Full-circle grooves for the archive cover. */
function rings(): string {
  let d = "";
  for (let r = 5; r <= 28; r += 2.3) {
    const left = (50 - r).toFixed(1);
    const right = (50 + r).toFixed(1);
    d += `M${left} 46A${r.toFixed(1)} ${r.toFixed(1)} 0 1 1 ${right} 46A${r.toFixed(1)} ${r.toFixed(1)} 0 1 1 ${left} 46`;
  }
  return d;
}

const COVERS = [
  {
    href: "/oracle",
    decade: 1980,
    title: "Who plays 2027",
    sub: "The Oracle's ranked, sourced picks",
    art: (
      <g fill="var(--print)">
        {[78, 64, 52, 40, 30, 22, 15].map((w, i) => (
          <rect key={i} x={50 - w / 2} y={16 + i * 9} width={w} height="6" />
        ))}
      </g>
    )
  },
  {
    href: "/archive",
    decade: 2020,
    title: "Every year",
    sub: "Lineups and sets since 1959",
    art: (
      <>
        <circle cx="50" cy="46" r="28" fill="var(--print)" />
        <path d={rings()} fill="none" stroke={INK} strokeWidth="0.5" />
      </>
    )
  },
  {
    href: "/sit-ins",
    decade: 2010,
    title: "Who sat in",
    sub: "Who joined whom on stage",
    art: (
      <>
        <circle cx="36" cy="44" r="24" fill="var(--print)" />
        <circle cx="66" cy="44" r="24" fill="#8f928a" />
      </>
    )
  },
  {
    href: "/setlists",
    decade: 1990,
    title: "What got played",
    sub: "Setlists fans wrote down",
    art: (
      <g fill="var(--print)">
        {[62, 88, 46, 74, 34].map((w, i) => (
          <rect key={i} x="0" y={20 + i * 8} width={w} height="5" />
        ))}
      </g>
    )
  },
  {
    href: "/wishlists",
    decade: 2000,
    title: "Who we want",
    sub: "Years of fan requests",
    art: (
      <g fill="var(--print)">
        {[14, 26, 20, 38, 32, 50, 62].map((h, i) => (
          <rect key={i} x={6 + i * 13} y={70 - h} width="9" height={h} />
        ))}
      </g>
    )
  },
  {
    href: "/bingo",
    decade: 1960,
    title: "Play bingo",
    sub: "Call the 2027 lineup",
    art: (
      <>
        {Array.from({ length: 25 }, (_, i) => (
          <rect
            key={i}
            x={26 + (i % 5) * 10}
            y={20 + Math.floor(i / 5) * 10}
            width="9"
            height="9"
            fill={[0, 6, 18, 24].includes(i) ? "var(--print)" : i === 12 ? INK : "#b4b7ac"}
          />
        ))}
      </>
    )
  }
];

/** The site's doors, as two-ink covers. The Oracle leads while 2027 is being called. */
export function HomeCovers() {
  return (
    <nav aria-label="Explore the archive" className="covers">
      {COVERS.map((c) => (
        <a key={c.href} href={c.href} className="cover" data-decade={c.decade}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            {c.art}
          </svg>
          <span className="sub liner">{c.sub}</span>
          <span className="title">{c.title}</span>
        </a>
      ))}
    </nav>
  );
}
