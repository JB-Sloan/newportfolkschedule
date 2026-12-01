/**
 * When 2027 tickets and announcements will likely happen, estimated from the
 * sourced history in data/festival-calendar.json. Once the festival announces
 * a real date, fill in `announced` there and it replaces the estimate.
 */
export type Sourced = { date: string; source: string; sourceTitle: string };
export type CalendarYear = {
  year: number;
  onsaleAnnounced: Sourced | null;
  onsale: Sourced | null;
  soldOut: { note: string; source: string; sourceTitle: string } | null;
  firstAct: (Sourced & { act: string }) | null;
};
export type CalendarData = {
  edition: number;
  festival: { start: string; end: string; source: string; sourceTitle: string };
  announced: { onsaleAnnounced: Sourced | null; onsale: Sourced | null; firstAct: Sourced | null };
  history: CalendarYear[];
};

export type Milestone = {
  key: "onsaleAnnounced" | "onsale" | "firstAct" | "festival";
  label: string;
  /** The single most likely day, or the confirmed one. */
  date: string;
  /** Inclusive range when estimated. */
  from?: string;
  to?: string;
  confirmed: boolean;
  basis: string;
  source?: { url: string; title: string };
};

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(utc(d) + n * DAY);
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

/** First given weekday (0 = Sunday) of a month, as YYYY-MM-DD. */
export function firstWeekday(year: number, month: number, weekday: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1, 12));
  return iso(first.getTime() + ((weekday - first.getUTCDay() + 7) % 7) * DAY);
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

export function estimateCalendar(data: CalendarData): Milestone[] {
  const y = data.edition;
  const years = data.history.map((h) => h.year);
  const span = `${Math.min(...years)}–${Math.max(...years)}`;
  const sales = data.history.flatMap((h) => (h.onsale ? [h.onsale.date] : []));
  const saleDays = sales.map((d) => Number(d.slice(8, 10)));
  const wednesdays = sales.filter((d) => new Date(utc(d)).getUTCDay() === 3).length;

  const sale: Milestone = data.announced.onsale
    ? { key: "onsale", label: "Tickets on sale", date: data.announced.onsale.date, confirmed: true, basis: "Announced by the festival.", source: { url: data.announced.onsale.source, title: data.announced.onsale.sourceTitle } }
    : {
        key: "onsale",
        label: "Tickets on sale",
        date: firstWeekday(y, 2, 3),
        from: `${y}-02-${String(Math.min(...saleDays)).padStart(2, "0")}`,
        to: `${y}-02-${String(Math.max(...saleDays)).padStart(2, "0")}`,
        confirmed: false,
        basis: `Every year ${span} went on sale between Feb ${Math.min(...saleDays)} and Feb ${Math.max(...saleDays)}, ${wednesdays} of ${sales.length} on the first Wednesday, at 1 PM ET on DICE.`
      };

  const leads = data.history.flatMap((h) => (h.onsaleAnnounced && h.onsale ? [daysBetween(h.onsaleAnnounced.date, h.onsale.date)] : []));
  const notice: Milestone = data.announced.onsaleAnnounced
    ? { key: "onsaleAnnounced", label: "Sale date announced", date: data.announced.onsaleAnnounced.date, confirmed: true, basis: "Announced by the festival.", source: { url: data.announced.onsaleAnnounced.source, title: data.announced.onsaleAnnounced.sourceTitle } }
    : sale.confirmed
      ? { key: "onsaleAnnounced", label: "Sale date announced", date: sale.date, confirmed: true, basis: "The sale date is out." }
      : {
          key: "onsaleAnnounced",
          label: "Sale date announced",
          date: addDays(sale.date, -median(leads)),
          from: addDays(sale.date, -Math.max(...leads)),
          to: addDays(sale.date, -Math.min(...leads)),
          confirmed: false,
          basis: `The festival has named the sale date ${Math.min(...leads)}–${Math.max(...leads)} days ahead.`
        };

  const gaps = data.history.flatMap((h) => (h.firstAct && h.onsale ? [daysBetween(h.onsale.date, h.firstAct.date)] : []));
  const first: Milestone = data.announced.firstAct
    ? { key: "firstAct", label: "First act revealed", date: data.announced.firstAct.date, confirmed: true, basis: "Announced by the festival.", source: { url: data.announced.firstAct.source, title: data.announced.firstAct.sourceTitle } }
    : {
        key: "firstAct",
        label: "First act revealed",
        date: addDays(sale.date, median(gaps)),
        confirmed: false,
        basis: `In every year with a known date (${gaps.length} of ${years.length}), the first act came ${median(gaps) === 1 ? "the day after the sale" : `${median(gaps)} days after the sale`}. The rest follow one at a time for months.`
      };

  const fest: Milestone = {
    key: "festival",
    label: "Festival weekend",
    date: data.festival.start,
    to: data.festival.end,
    confirmed: true,
    basis: "Dates set by the festival.",
    source: { url: data.festival.source, title: data.festival.sourceTitle }
  };

  return [notice, sale, first, fest];
}

const FMT = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const showDay = (d: string) => FMT.format(new Date(utc(d)));
export function showRange(from: string, to: string): string {
  const a = SHORT.format(new Date(utc(from)));
  const b = SHORT.format(new Date(utc(to)));
  return from.slice(0, 7) === to.slice(0, 7) ? `${a}–${b.split(" ")[1]}` : `${a}–${b}`;
}

/** "in 9 weeks", "in 4 days", "today", or null once it has passed. */
export function untilText(date: string, today: string): string | null {
  const d = daysBetween(today, date);
  if (d < 0) return null;
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d < 21) return `in ${d} days`;
  if (d < 120) return `in ${Math.round(d / 7)} weeks`;
  return `in ${Math.round(d / 30.4)} months`;
}
