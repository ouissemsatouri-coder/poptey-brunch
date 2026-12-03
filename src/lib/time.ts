export const TIME_ZONE = "Europe/Paris";

const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  dateStyle: "long",
  timeStyle: "short",
});
const dateFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, dateStyle: "long" });
const shortFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** « 3 décembre 2026 à 19:43 » (heure de Paris) */
export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "";
  return dateTimeFmt.format(new Date(d));
}
export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  return dateFmt.format(new Date(d));
}
/** « 03/12/2026 19:43 » (heure de Paris), pour les exports */
export function formatShort(d: Date | string | null | undefined): string {
  if (!d) return "";
  return shortFmt.format(new Date(d)).replace(",", "");
}

function partsInZone(ts: number) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(ts))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Décalage (ms) entre Paris et UTC à l'instant ts */
function offsetAt(ts: number): number {
  const p = partsInZone(ts);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** Convertit une saisie « YYYY-MM-DDTHH:mm » (heure de Paris) en Date UTC */
export function parisInputToDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value ?? "");
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let ts = guess - offsetAt(guess);
  ts = guess - offsetAt(ts);
  return new Date(ts);
}

/** Date -> « YYYY-MM-DDTHH:mm » en heure de Paris, pour <input type="datetime-local"> */
export function dateToParisInput(d: Date | string): string {
  const p = partsInZone(new Date(d).getTime());
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Jour calendaire à Paris, « YYYY-MM-DD » */
export function parisDay(d: Date = new Date()): string {
  return dateToParisInput(d).slice(0, 10);
}
