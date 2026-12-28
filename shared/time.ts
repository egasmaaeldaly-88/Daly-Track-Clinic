export interface LocalNow { date: string; minutes: number }

/** Wall clock of a time zone; Intl applies daylight saving. */
export function localNow(timeZone: string, at: Date = new Date()): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at).map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export interface Shift { start_min: number; end_min: number }
export const units = (start: number, duration: number) =>
  Array.from({ length: duration / 15 }, (_, i) => start + i * 15);

/**
 * Bookable starts on the doctor's grid. walkIn (staff only) also keeps a time that has started
 * today and has not ended. Taken units are removed here, not for write validation.
 */
export function openStarts(
  shifts: Shift[], duration: number, date: string, now: LocalNow, taken: ReadonlySet<number> = new Set(), walkIn = false,
): number[] {
  if (date < now.date) return [];
  const out: number[] = [];
  for (const s of shifts) {
    for (let t = s.start_min; t + duration <= s.end_min; t += duration) {
      if (date === now.date && (walkIn ? t + duration <= now.minutes : t <= now.minutes)) continue;
      if (units(t, duration).every((u) => !taken.has(u))) out.push(t);
    }
  }
  return out;
}

/** The UTC instant a local day starts, written like SQLite datetime('now'). */
export function dayStartUtc(date: string, timeZone: string): string {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const offset = (at: number) => {
    const local = localNow(timeZone, new Date(at));
    return Date.parse(`${local.date}T00:00:00Z`) + local.minutes * 60_000 - at;
  };
  // The second pass corrects a daylight saving change between the two instants.
  const at = midnight - offset(midnight - offset(midnight));
  return new Date(at).toISOString().slice(0, 19).replace('T', ' ');
}
