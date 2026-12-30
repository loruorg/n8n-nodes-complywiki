// Runs the end-to-end tests: the built package in one version of n8n. Needs Docker on Linux and a build.
// Usage: run.mjs N8N_VERSION [TEST...]

import * as days from './days.mjs';
import * as e2e from './e2e.mjs';
import { start } from './n8n.mjs';

const [version, ...only] = process.argv.slice(2);
if (!version) {
	console.error('Give a version of n8n, such as stable.');
	process.exit(1);
}
const CLOCK_TESTS = ['noticesOverDays', 'siteIsDown'];
const isWanted = (name) => only.length === 0 || only.includes(name);

/** Runs the tests of one file in their own n8n, and returns how many failed. */
async function suite({ tests }, { clock }) {
	if (only.length > 0 && !only.some((name) => CLOCK_TESTS.includes(name) === clock)) return 0;
	const server = await start(version, { clock });
	let failures = 0;
	const report = async (name, test) => {
		const begin = performance.now();
		try {
			await test();
			console.log(`ok: ${name} (${((performance.now() - begin) / 1000).toFixed(1)} s)`);
		} catch (error) {
			failures++;
			console.log(`FAIL: ${name}`);
			console.error(error);
		}
	};
	try {
		await server.ready();
		const list = Object.entries(await tests(server)).filter(([name]) => isWanted(name));
		// The tests that move the clock share it, so they go one after the other.
		if (clock) for (const entry of list) await report(...entry);
		else await Promise.all(list.map((entry) => report(...entry)));
	} catch (error) {
		failures++;
		console.error(error);
	} finally {
		if (failures > 0) console.error((await server.log()).split('\n').slice(-40).join('\n'));
		await server.stop();
	}
	return failures;
}

const failures = await Promise.all([suite(e2e, { clock: false }), suite(days, { clock: true })]);
process.exit(failures.some((count) => count > 0) ? 1 : 0);
