// Tests the trigger in a real n8n whose clock the test moves, so that days pass in seconds.

import assert from 'node:assert/strict';

import { row, until } from './n8n.mjs';

const DAY_MS = 86_400_000;
const { dates } = await (await fetch('https://comply.wiki/api/deadlines.json')).json();

export async function tests(server) {
	const far = new Date(Date.now() + 40 * DAY_MS).toISOString().slice(0, 10);
	const { date, slug } = dates.find((entry) => entry.date > far);
	/** The text of a time some days before the date. */
	const before = (days, time) =>
		`${new Date(Date.parse(date) - days * DAY_MS).toISOString().slice(0, 10)}T${time}Z`;

	const create = async (n8n, daysBefore) => {
		const trigger = {
			name: 'Before a date',
			type: 'n8n-nodes-complywiki.complyWikiTrigger',
			parameters: { frameworks: [slug], daysBefore, hour: 9 },
		};
		const next = { name: 'Next', type: 'n8n-nodes-base.noOp' };
		return (await n8n.create(`Before ${date}`, ...row([trigger, next]))).id;
	};
	const given = async (n8n, id) => {
		const found = await n8n.executions(id, 'Before a date');
		return found
			.flatMap(({ output }) => output)
			.filter((item) => item.date === date)
			.map((item) => [item.daysBefore, item.daysUntil]);
	};
	const wait = (n8n, id, count) =>
		until(`${count} notices`, async () => {
			const found = await given(n8n, id);
			return found.length >= count && found;
		});
	const settle = () => new Promise((resolve) => setTimeout(resolve, 2500));

	return {
		async noticesOverDays() {
			await server.setClock(before(31, '10:00:00'));
			let n8n = await server.connect();
			const id = await create(n8n, '30, 7');
			await n8n.setActive(id, true);
			await settle();
			assert.deepEqual(await given(n8n, id), []);
			await n8n.setActive(id, false);

			// The daily check at 9:00.
			await server.setClock(before(30, '08:59:54'));
			n8n = await server.connect();
			await n8n.setActive(id, true);
			assert.deepEqual(await given(n8n, id), []);
			assert.deepEqual(await wait(n8n, id, 1), [[30, 30]]);

			// The same day again.
			await n8n.setActive(id, false);
			await n8n.setActive(id, true);
			await settle();
			assert.deepEqual(await given(n8n, id), [[30, 30]]);

			// n8n was off on the seventh day before the date.
			await server.setClock(before(5, '12:00:00'));
			await server.restart();
			n8n = await server.connect();
			const all = [
				[30, 30],
				[7, 5],
			];
			assert.deepEqual(await wait(n8n, id, 2), all);
			await server.restart();
			n8n = await server.connect();
			await settle();
			assert.deepEqual(await given(n8n, id), all);
		},

		async siteIsDown() {
			const hosts = (command) =>
				server.docker('exec', '-u', '0', server.container, 'sh', '-c', command);
			await server.setClock(before(3, '08:59:54'));
			const n8n = await server.connect();
			const id = await create(n8n, '3');
			await n8n.setActive(id, true);
			await hosts('cp /etc/hosts /tmp/hosts && echo "127.0.0.1 comply.wiki" >> /etc/hosts');
			await until('the failed check', async () =>
				(await server.log()).includes('comply.wiki does not answer'),
			);
			assert.deepEqual(await given(n8n, id), []);
			await hosts('cat /tmp/hosts > /etc/hosts');
			assert.deepEqual(await wait(n8n, id, 1), [[3, 3]]);
		},
	};
}
