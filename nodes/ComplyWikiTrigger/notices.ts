import { addDays, daysBetween } from '../ComplyWiki/days';

/** n8n or the site can be down at the time of the check. A notice can come this many days late. */
const LATE_DAYS = 7;

/** The static data of the trigger node, which n8n saves in its database. */
export interface SavedNotices {
	/** The day of the first check. Notices from before that day do not come late. */
	since?: string;
	/** One text for each notice that was given: the date, the framework and the days before. */
	given?: string[];
}

interface Dated {
	date: string;
	slug: string;
}

/** The days in the field, such as '90, 30, 7'. An expression can give a number or a list. */
export function parseDays(value: unknown): number[] {
	const entries = String(value ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter((entry) => entry !== '');
	if (entries.length === 0 || entries.some((entry) => !/^\d{1,4}$/.test(entry))) {
		throw new Error(`'Days Before' has the value '${entries.join(', ')}'`);
	}
	return [...new Set(entries.map(Number))].sort((a, b) => b - a);
}

/** The notice that comes next for a date, or the last one when all of them passed. */
export function nextNotice(daysUntil: number, daysBefore: number[]): number {
	return daysBefore.find((days) => days <= daysUntil) ?? Math.min(...daysBefore);
}

/**
 * The entries with a notice for today, and a record that they got it. An entry gets the notice
 * nearest to its date only, so that a late check does not give several for one date.
 */
export function takeNotices<T extends Dated>(
	entries: T[],
	daysBefore: number[],
	today: string,
	saved: SavedNotices,
): Array<T & { daysBefore: number }> {
	const since = saved.since ?? today;
	const given = new Set(saved.given ?? []);
	const due = entries.flatMap((entry) => {
		const daysUntil = daysBetween(today, entry.date);
		const days = Math.min(...daysBefore.filter((value) => value >= daysUntil));
		if (daysUntil < 0 || days - daysUntil > LATE_DAYS) return [];
		if (addDays(entry.date, -days) < since) return [];
		const key = `${entry.date} ${entry.slug} ${days}`;
		return given.has(key) ? [] : [{ key, notice: { ...entry, daysBefore: days } }];
	});
	saved.since = since;
	// A date that passed gets no more notices, so its record can go.
	saved.given = [...new Set([...given, ...due.map(({ key }) => key)])].filter(
		(key) => key.slice(0, today.length) >= today,
	);
	return due.map(({ notice }) => notice);
}
