// Use calendar days in Turkey, not the browser's time zone or a year-resetting ordinal.
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function turkeyDay(at = Date.now()): number {
  const parts = dayFormatter.formatToParts(new Date(at));
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return Date.UTC(value('year'), value('month') - 1, value('day')) / 86_400_000;
}
