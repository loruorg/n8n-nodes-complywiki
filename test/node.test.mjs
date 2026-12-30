import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { ComplyWiki, FILES, n8n } from './site.mjs';

const node = new ComplyWiki();
const DEFAULTS = {
	kind: 'all',
	severity: 'any',
	frameworks: [],
	returnAll: true,
	includeChecklist: false,
	daysAhead: 365,
	daysBack: 0,
};

async function run(resource, operation, parameters = {}, options = {}) {
	const context = n8n({ ...DEFAULTS, resource, operation, ...parameters }, options);
	const [output] = await node.execute.call(context);
	return output.map(({ json }) => json);
}
const ids = (items) => items.map(({ id }) => id);

test('a checklist gives one item for each entry', async () => {
	const items = await run('checklist', 'get', { framework: 'soc-2' });
	assert.deepEqual(items[0], {
		framework: 'SOC 2',
		slug: 'soc-2',
		section: 'Before',
		kind: 'checklist',
		id: 'scope',
		item: 'Item scope',
		response: 'Done',
		cite: 'CC1',
		severity: null,
		detail: 'Write it down.',
		url: 'https://comply.wiki/soc-2#soc-2--scope',
		sectionNotes: [],
	});
	assert.equal(items[2].sectionNotes[0].title, 'Only for customers');
	assert.deepEqual(ids(items), ['scope', 'policies', 'tell']);
});

test('a checklist can have one kind and one severity', async () => {
	const get = async (more) => ids(await run('checklist', 'get', { framework: 'soc-2', ...more }));
	assert.deepEqual(await get({ kind: 'checklist' }), ['scope', 'policies']);
	assert.deepEqual(await get({ kind: 'incident' }), ['tell']);
	assert.deepEqual(await get({ kind: 'checklist', severity: 'warning' }), ['policies']);
	assert.deepEqual(await get({ severity: 'caution' }), []);
});

test('an expression can name a framework as a person writes it', async () => {
	for (const framework of ['SOC 2', 'soc2', ' Soc-2 ']) {
		assert.equal((await run('checklist', 'get', { framework })).length, 3);
	}
	await assert.rejects(run('checklist', 'get', { framework: 'SOX' }), (error) => {
		assert.equal(error.message, "comply.wiki has no framework with the name 'SOX'");
		assert.equal(error.description, 'Use one of these: soc-2, pci-dss, gdpr.');
		return true;
	});
});

test('a framework comes without its checklist, or with it', async () => {
	const [bare] = await run('framework', 'get', { framework: 'soc-2' });
	assert.equal('procedures' in bare, false);
	const [full] = await run('framework', 'get', { framework: 'soc-2', includeChecklist: true });
	assert.equal(full.procedures.length, 2);
	assert.deepEqual(await run('framework', 'getAll'), FILES.frameworks.frameworks);
	assert.equal((await run('framework', 'getAll', { returnAll: false, limit: 2 })).length, 2);
});

test('shared controls are counted for the chosen frameworks, most shared first', async () => {
	const get = (frameworks) => run('sharedControl', 'getAll', { frameworks });
	assert.deepEqual(ids(await get([])), ['three', 'two', 'others']);
	assert.deepEqual(ids(await get(['soc-2', 'pci-dss'])), ['three']);
	assert.deepEqual(ids(await get('SOC 2, GDPR')), ['two', 'three']);
	// With one framework: its controls that others ask for too.
	const own = await get(['soc-2']);
	assert.deepEqual(ids(own), ['three', 'two']);
	assert.equal(own[0].sharedBy, 3);
	assert.deepEqual(
		own[0].frameworks.map(({ framework, url }) => [framework, url]),
		[
			['SOC 2', 'https://comply.wiki/soc-2#soc-2--scope'],
			['PCI DSS', 'https://comply.wiki/pci-dss'],
			['GDPR', 'https://comply.wiki/gdpr'],
		],
	);
});

test('dates are inside the window and in order', async (t) => {
	t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T12:00:00Z') });
	const get = async (more) =>
		(await run('date', 'getAll', more)).map(({ date, daysUntil }) => [date, daysUntil]);
	assert.deepEqual(await get(), [
		['2026-12-30', 0],
		['2027-01-29', 30],
		['2027-03-01', 61],
	]);
	assert.deepEqual(await get({ daysAhead: 30, daysBack: 5 }), [
		['2026-12-25', -5],
		['2026-12-30', 0],
		['2027-01-29', 30],
	]);
	assert.deepEqual(await get({ daysAhead: 29, frameworks: ['gdpr'] }), []);
});

test('each file is read once, with the version in the User-Agent', async () => {
	const requests = [];
	const items = [{ json: {} }, { json: {} }, { json: {} }];
	const context = { getInputData: () => items };
	const output = await run('checklist', 'get', { framework: 'soc-2' }, { requests, context });
	assert.equal(output.length, 9);
	assert.deepEqual(
		requests.map(({ url }) => url),
		['https://comply.wiki/api/frameworks.json', 'https://comply.wiki/api/soc-2.json'],
	);
	const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
	assert.deepEqual(requests[0].headers, { 'User-Agent': `comply-wiki-n8n/${version}` });
});

test('an error names the problem, and can go on as an item', async () => {
	const down = new Error('connect ECONNREFUSED');
	await assert.rejects(run('framework', 'getAll', {}, { files: down }), (error) => {
		assert.equal(error.message, 'comply.wiki does not answer');
		assert.match(error.description, /frameworks\.json.*ECONNREFUSED/);
		return true;
	});
	const missing = Object.assign(new Error('Not found'), { response: { status: 503 } });
	await assert.rejects(run('framework', 'getAll', {}, { files: missing }), {
		message: 'comply.wiki answered with status 503',
	});
	const files = { ...FILES, frameworks: '<html>' };
	await assert.rejects(run('framework', 'getAll', {}, { files }), {
		message: 'The answer is not from comply.wiki',
	});
	const context = { continueOnFail: () => true };
	const [item] = await run('framework', 'get', { framework: 'x' }, { context });
	assert.match(item.error, /no framework/);
});

test('the options of the framework field come from the site', async () => {
	const options = await node.methods.loadOptions.getFrameworks.call(n8n({}));
	assert.deepEqual(options[0], { name: 'SOC 2', value: 'soc-2', description: 'SOC 2 in full' });
});
