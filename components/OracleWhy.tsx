import type { Contribution } from "@/lib/oracle";

/** Largest absolute contribution one feature can make (F03, −15). */
const SCALE = 15;

const SHORT: Record<string, string> = {
  F01_prior_history: "Newport history",
  F02_tour_adjacency: "Touring nearby",
  F03_availability_conflict: "Ruled out",
  F04_album_cycle: "New music",
  F06_orbit_centrality: "Stage-mates",
  F13_festival_circuit: "Festival circuit",
  F20_crowd_pick_rate: "Fan demand",
  F21_recency_cooldown: "Back to back",
  F24_unfinished_business: "Unfinished business",
  F25_programmer_signal: "Programmer signal"
};

export const featureShortName = (key: string, fallback: string) => SHORT[key] ?? fallback;

/**
 * One artist's score, feature by feature: points, a bar from a shared zero
 * line (gains right, penalties left), the plain-language reason and its source.
 */
export function OracleWhy({ breakdown, score }: { breakdown: Contribution[]; score: number }) {
  if (!breakdown.length) {
    return <p className="liner mt-2 text-sm">No scored features yet.</p>;
  }
  return (
    <div>
      <ul className="why">
        {breakdown.map((c) => {
          const pts = Number(c.contribution);
          const neg = pts < 0;
          const width = `${Math.min(1, Math.abs(pts) / SCALE) * (neg ? 25 : 75)}%`;
          const src = c.sources?.find((s) => s?.url);
          return (
            <li key={c.feature}>
              <span className="pts" data-neg={neg || undefined}>
                {pts > 0 ? "+" : ""}
                {pts.toFixed(1)}
              </span>
              <span className="what">
                {featureShortName(c.feature, c.name)}
                <span className="liner"> × {Number(c.weight)}</span>
              </span>
              <span className="track" aria-hidden="true">
                <span className={neg ? "fill neg" : "fill pos"} style={{ width }} />
              </span>
              <span className="say liner">
                {c.explanation}
                {src ? (
                  <>
                    {" "}
                    <a href={src.url} className="underline" rel="noopener noreferrer" target="_blank">
                      source
                    </a>
                  </>
                ) : c.basis ? (
                  <span className="note"> · {c.basis}</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="liner mt-3 text-sm">
        Score {score.toFixed(1)} = the sum of the lines above. Points are weight × a 0–1 strength.
      </p>
    </div>
  );
}
