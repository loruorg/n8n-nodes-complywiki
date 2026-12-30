import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { ComplyWikiTrigger, n8n } from './site.mjs';

const require = createRequire(import.meta.url);
const { clock } = require('../dist/nodes/ComplyWiki/days.js');
const {
	nextNotice,
	parseDays,
	takeNotices,
} = require('../dist/nodes/ComplyWikiTrigger/notices.js');

const entry = { date: '2027-04-02', slug: 'gdpr' };
const DAYS = [90, 30, 7];

test('a notice is given once for a date and a number of days', () => {
	const saved = {};
	const on = (day, entries = [entry]) =>
		takeNotices(entries, DAYS, day, saved).map(({ daysBefore }) => daysBefore);
	assert.deepEqual(on('2027-01-01'), []);
	assert.deepEqual(on('2027-01-02'), [90]);
	assert.deepEqual(on('2027-01-02'), []);
	assert.deepEqual(on('2027-01-03'), []);
	assert.deepEqual(on('2027-03-03'), [30]);
	assert.deepEqual(on('2027-03-26'), [7]);
	assert.deepEqual(on('2027-04-02'), []);
	// The site changed the label or the entry: still the same date.
	assert.deepEqual(on('2027-03-27', [{ ...entry, label: 'New words' }]), []);
	// The date moved, so it is a new date.
	assert.deepEqual(on('2027-04-03', [{ ...entry, date: '2027-05-03' }]), [30]);
	assert.deepEqual(saved, { since: '2027-01-01', given: ['2027-05-03 gdpr 30'] });
});

test('two dates of one framework on one day both come', () => {
	const two = [
		{ ...entry, label: 'a' },
		{ ...entry, label: 'b' },
	];
	const saved = {};
	assert.equal(takeNotices(two, DAYS, '2027-03-26', saved).length, 2);
	assert.equal(takeNotices(two, DAYS, '2027-03-26', saved).length, 0);
});

test('a missed notice comes late, but not one from before the first check', () => {
	const late = (day, since) =>
		takeNotices([entry], DAYS, day, { since }).map(({ daysBefore }) => daysBefore);
	assert.deepEqual(late('2027-03-05', '2027-01-01'), [30]);
	assert.deepEqual(late('2027-03-10', '2027-01-01'), [30]);
	assert.deepEqual(late('2027-03-11', '2027-01-01'), []);
	assert.deepEqual(late('2027-03-05', '2027-03-04'), []);
	assert.deepEqual(late('2027-03-05', undefined), []);
	// After a long stop there is one notice for a date, not one for each number.
	assert.deepEqual(
		takeNotices([entry], [3, 2, 1, 0], '2027-04-01', { since: '2027-01-01' }).length,
		1,
	);
});

test('the field takes text, a number or a list', () => {
	assert.deepEqual(parseDays('7, 90,30, 7'), [90, 30, 7]);
	assert.deepEqual(parseDays(30), [30]);
	assert.deepEqual(parseDays([1, 0]), [1, 0]);
	for (const wrong of ['', 'soon', '-3', '1.5', '7 30', undefined]) {
		assert.throws(() => parseDays(wrong), /'Days Before' has the value/);
	}
});

test('a manual test shows the notice that comes next', () => {
	assert.equal(nextNotice(184, DAYS), 90);
	assert.equal(nextNotice(30, DAYS), 30);
	assert.equal(nextNotice(3, DAYS), 7);
});

test('the day is the day in the time zone of the workflow', () => {
	const now = new Date('2026-12-31T23:30:00Z');
	assert.deepEqual(clock('Etc/UTC', now), { today: '2026-12-31', hour: 23 });
	assert.deepEqual(clock('Asia/Tokyo', now), { today: '2027-01-01', hour: 8 });
	assert.deepEqual(clock('Europe/Berlin', now), { today: '2027-01-01', hour: 0 });
});

/** Starts the trigger at a time, and returns what it did. */
async function start(t, now, { mode = 'trigger', saved = {}, files, ...parameters } = {}) {
	t.mock.timers.reset();
	t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });
	const did = { emitted: [], errors: [], crons: [], requests: [], saved };
	const context = {
		getMode: () => mode,
		getWorkflowStaticData: () => saved,
		emit: ([items]) => did.emitted.push(...items.map(({ json }) => json)),
		emitError: (error) => did.errors.push(error.message),
	};
	const helpers = {
		registerCron: ({ expression }, onTick) => did.crons.push({ expression, onTick }),
	};
	const fields = { frameworks: [], daysBefore: '90, 30, 7', hour: 9, ...parameters };
	const options = { requests: did.requests, context, helpers, ...(files && { files }) };
	const response = await new ComplyWikiTrigger().trigger.call(n8n(fields, options));
	await response.manualTriggerFunction?.();
	return did;
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the trigger looks once a day at its hour', async (t) => {
	const before = await start(t, '2026-12-30T08:59:00Z');
	assert.deepEqual([before.requests.length, before.emitted.length], [0, 0]);
	assert.equal(before.crons[0].expression, '0 0 9 * * *');
	before.crons[0].onTick();
	await settle();
	assert.deepEqual(before.emitted, [
		{
			framework: 'GDPR',
			slug: 'gdpr',
			date: '2027-01-29',
			daysUntil: 30,
			label: 'GDPR date',
			tentative: false,
			url: 'https://comply.wiki/gdpr',
			daysBefore: 30,
		},
	]);
});

test('a start after the hour looks at once, and does not repeat a notice', async (t) => {
	const first = await start(t, '2026-12-30T10:00:00Z');
	assert.equal(first.emitted.length, 1);
	const again = await start(t, '2026-12-30T11:00:00Z', { saved: first.saved });
	assert.equal(again.emitted.length, 0);
	const other = await start(t, '2026-12-30T10:00:00Z', { frameworks: ['soc-2'] });
	assert.equal(other.emitted.length, 0);
});

test('a manual test gives the next date and saves nothing', async (t) => {
	const manual = await start(t, '2026-12-31T00:00:00Z', { mode: 'manual' });
	assert.deepEqual([manual.emitted[0].date, manual.emitted[0].daysBefore], ['2027-01-29', 7]);
	assert.deepEqual([manual.saved, manual.crons], [{}, []]);
	await assert.rejects(
		start(t, '2026-12-31T00:00:00Z', { mode: 'manual', frameworks: ['soc-2'] }),
		/no date ahead/,
	);
});

test('a failed check is reported to n8n, and a wrong field stops the start', async (t) => {
	const files = new Error('down');
	const did = await start(t, '2026-12-30T08:00:00Z', { files });
	did.crons[0].onTick();
	await settle();
	assert.deepEqual(did.errors, ['comply.wiki does not answer']);
	await assert.rejects(start(t, '2026-12-30T10:00:00Z', { files }), /does not answer/);
	await assert.rejects(start(t, '2026-12-30T10:00:00Z', { daysBefore: 'soon' }), /Days Before/);
	await assert.rejects(start(t, '2026-12-30T10:00:00Z', { hour: 24 }), /Hour/);
	await assert.rejects(start(t, '2026-12-30T10:00:00Z', { frameworks: 'sox' }), /no framework/);
});
