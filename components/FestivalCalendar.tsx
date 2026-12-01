import Link from "next/link";
import calendar from "@/data/festival-calendar.json";
import { estimateCalendar, showDay, showRange, untilText, type CalendarData } from "@/lib/calendar";

const NY_TODAY = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

/**
 * The 2027 calendar: when the sale date gets announced, when tickets go on
 * sale, when the first act lands, and the festival itself. Estimates are
 * labeled as such and show their basis; every past date links to a source.
 */
export function FestivalCalendar() {
  const data = calendar as CalendarData;
  const today = NY_TODAY();
  const milestones = estimateCalendar(data);
  const firstAct = milestones.find((m) => m.key === "firstAct");

  return (
    <section className="calendar" aria-labelledby="calendar-head">
      <h2 id="calendar-head">The road to Newport {data.edition}</h2>
      <p className="mt-2 max-w-2xl">
        Tickets sell out in minutes, before anyone is announced. Then the lineup comes out one act at a time.
      </p>
      <ol className="milestones">
        {milestones.map((m) => {
          const until = untilText(m.date, today);
          const passed = until === null && m.key !== "festival";
          return (
            <li key={m.key} data-confirmed={m.confirmed} data-passed={passed}>
              <span className="liner text-sm">{m.label}</span>
              <span className="when">
                {m.key === "festival" && m.to
                  ? showRange(m.date, m.to)
                  : m.key === "onsaleAnnounced" && !m.confirmed && m.from && m.to
                    ? showRange(m.from, m.to)
                    : showDay(m.date)}
              </span>
              <span className="text-sm">
                {m.confirmed ? <strong>Confirmed</strong> : <strong>Estimate</strong>}
                {!m.confirmed && m.from && m.to && m.key !== "onsaleAnnounced" ? `, likely ${showRange(m.from, m.to)}` : ""}
                {until ? `. ${until[0].toUpperCase()}${until.slice(1)}.` : passed ? ". Passed." : "."}
              </span>
              <span className="text-sm note">
                {m.basis}
                {m.source ? (
                  <>
                    {" "}
                    <a href={m.source.url} className="underline" target="_blank" rel="noreferrer">
                      Source
                    </a>
                  </>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
      {firstAct && !firstAct.confirmed ? (
        <p className="mt-5">
          Bingo closes when the first act is announced.{" "}
          <Link href="/bingo" className="text-link">
            Lock your card before {showDay(firstAct.date)}
          </Link>
          .
        </p>
      ) : null}
      <details className="mt-5">
        <summary>How we estimate this</summary>
        <div className="overflow-x-auto">
          <table className="past">
            <caption className="sr-only">Past ticket sales and first announcements</caption>
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Sale date announced</th>
                <th scope="col">On sale</th>
                <th scope="col">Sold out</th>
                <th scope="col">First act</th>
              </tr>
            </thead>
            <tbody>
              {data.history.map((h) => (
                <tr key={h.year}>
                  <th scope="row">{h.year}</th>
                  <td>{h.onsaleAnnounced ? <a href={h.onsaleAnnounced.source} target="_blank" rel="noreferrer">{showDay(h.onsaleAnnounced.date)}</a> : "Not found"}</td>
                  <td>{h.onsale ? <a href={h.onsale.source} target="_blank" rel="noreferrer">{showDay(h.onsale.date)}</a> : "Not found"}</td>
                  <td>{h.soldOut ? <a href={h.soldOut.source} target="_blank" rel="noreferrer">{h.soldOut.note}</a> : "Not found"}</td>
                  <td>
                    {h.firstAct ? (
                      <a href={h.firstAct.source} target="_blank" rel="noreferrer">
                        {showDay(h.firstAct.date)}, {h.firstAct.act}
                      </a>
                    ) : (
                      "Not found"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm">
          Every date links to the report it came from. These are patterns, not promises: the festival sets its own
          calendar, and an estimate here turns into a confirmed date as soon as it&apos;s announced.
        </p>
      </details>
    </section>
  );
}
