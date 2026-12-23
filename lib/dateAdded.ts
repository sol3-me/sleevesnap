/** Earlier than any record worth collecting, so most likely a typing mistake. */
export const EARLIEST_DATE = '1900-01-01';

/** What a date field shows for a moment in time, as YYYY-MM-DD where the user is. */
export function toDateField(time: number): string {
  const date = new Date(time);
  const pad = (part: number, length: number) => String(part).padStart(length, '0');
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/** The moment to save for what's in a date field, or undefined if it isn't a date something could have been added. */
export function fromDateField(value: string, previous: number, now = Date.now()): number | undefined {
  // Keeps the time of day, which is what orders albums added on the same day.
  if (value === toDateField(previous)) return previous;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < EARLIEST_DATE || value > toDateField(now)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  // Midday is still the same day in most other time zones.
  const time = new Date(year, month - 1, day, 12).getTime();
  // The 30th of February would have rolled over into March.
  return toDateField(time) === value ? Math.min(time, now) : undefined;
}
