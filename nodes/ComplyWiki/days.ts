const DAY_MS = 86_400_000;

/** The day and the hour in a time zone. The day has the form of the dates of the site: 2027-04-02. */
export function clock(timeZone: string, now = new Date()): { today: string; hour: number } {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(now);
	const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
	return {
		today: `${read('year')}-${read('month')}-${read('day')}`,
		hour: Number(read('hour')),
	};
}

export function daysBetween(from: string, to: string): number {
	return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function addDays(day: string, days: number): string {
	return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}
