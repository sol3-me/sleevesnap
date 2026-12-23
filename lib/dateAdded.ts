/** What a date field shows for a moment in time, as YYYY-MM-DD where the user is. */
export function toDateField(_time: number): string {
  return '';
}

/** The moment to save for what's in a date field, or undefined if it isn't a date something could have been added. */
export function fromDateField(_value: string, _previous: number, _now = Date.now()): number | undefined {
  return undefined;
}
