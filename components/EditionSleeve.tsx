import Link from "next/link";

const OUTER = 92;
const INNER = 14;

/** Quarter-circle grooves around the bottom-right corner, outermost first. */
function grooves(from: number, to: number, total: number): string {
  const step = (OUTER - INNER) / Math.max(total, 1);
  let d = "";
  for (let i = from; i < to; i++) {
    const r = +(OUTER - i * step).toFixed(2);
    d += `M${+(100 - r).toFixed(2)} 100A${r} ${r} 0 0 1 100 ${+(100 - r).toFixed(2)}`;
  }
  return d;
}

/**
 * One edition as a record sleeve. Every groove is a set that year; the heavy
 * ones have a setlist or guest on record, so documenting a year inks it in.
 */
export function EditionSleeve({
  year,
  sets,
  documented,
  cancelled,
  linked = true
}: {
  year: number;
  sets: number;
  documented: number;
  cancelled: boolean;
  linked?: boolean;
}) {
  const state = cancelled ? "cancelled" : sets === 0 ? "upcoming" : "held";
  const detail = cancelled ? "Cancelled" : sets === 0 ? "Lineup to come" : `${sets} sets`;
  const step = (OUTER - INNER) / Math.max(sets, 1);

  const label = `${year}: ${detail}${state === "held" ? `, ${documented} documented` : ""}`;
  const art = (
    <>
      <span className="numeral" aria-hidden="true">
        {String(year).slice(2)}
      </span>
      {state === "held" ? (
        <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="#151715">
          <path d={grooves(documented, sets, sets)} strokeWidth={Math.min(0.45, step * 0.22)} />
          <path d={grooves(0, documented, sets)} strokeWidth={Math.min(2.4, step * 0.72)} />
        </svg>
      ) : null}
      <span className="legend liner" aria-hidden="true">
        <span>{year}</span>
        <span>{detail}</span>
      </span>
    </>
  );

  return linked ? (
    <Link href={`/archive/${year}`} className="sleeve" data-state={state} aria-label={label}>
      {art}
    </Link>
  ) : (
    <div className="sleeve" data-state={state} role="img" aria-label={label}>
      {art}
    </div>
  );
}
