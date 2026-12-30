// A small invented site and the parts of n8n that the nodes use, for the unit tests.

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const { ComplyWiki } = require('../dist/nodes/ComplyWiki/ComplyWiki.node.js');
export const {
	ComplyWikiTrigger,
} = require('../dist/nodes/ComplyWikiTrigger/ComplyWikiTrigger.node.js');

const URL_OF = 'https://comply.wiki';
const framework = (slug, designation) => ({
	slug,
	designation,
	fullName: `${designation} in full`,
	url: `${URL_OF}/${slug}`,
	json: `${URL_OF}/api/${slug}.json`,
});
const soc2 = framework('soc-2', 'SOC 2');
const pci = framework('pci-dss', 'PCI DSS');
const gdpr = framework('gdpr', 'GDPR');
const entry = (id, more) => ({
	id,
	item: `Item ${id}`,
	response: 'Done',
	url: `${URL_OF}/soc-2#soc-2--${id}`,
	...more,
});
const date = (day, { slug, designation, url }, tentative = false) => ({
	date: day,
	label: `${designation} date`,
	tentative,
	slug,
	designation,
	url,
});

export const FILES = {
	frameworks: { frameworks: [soc2, pci, gdpr] },
	'soc-2': {
		...soc2,
		facts: [],
		procedures: [
			{
				id: 'before',
				title: 'Before',
				kind: 'checklist',
				items: [
					entry('scope', { cite: 'CC1', detail: 'Write it down.' }),
					entry('policies', { severity: 'warning' }),
				],
			},
			{
				id: 'breach',
				title: 'A breach',
				kind: 'incident',
				items: [entry('tell', { severity: 'warning' })],
			},
		],
	},
	crosswalk: {
		controls: [
			{
				id: 'two',
				label: 'Two',
				family: 'F',
				gloss: 'g',
				frameworks: [
					{ slug: 'soc-2', cite: 'a' },
					{ slug: 'gdpr', cite: 'b' },
				],
			},
			{
				id: 'three',
				label: 'Three',
				family: 'F',
				gloss: 'g',
				frameworks: [
					{ slug: 'soc-2', cite: 'a', item: 'scope' },
					{ slug: 'pci-dss', cite: 'b' },
					{ slug: 'gdpr', cite: 'c' },
				],
			},
			{
				id: 'others',
				label: 'Others',
				family: 'F',
				gloss: 'g',
				frameworks: [
					{ slug: 'pci-dss', cite: 'a' },
					{ slug: 'gdpr', cite: 'b' },
				],
			},
		],
	},
	deadlines: {
		dates: [
			date('2027-03-01', gdpr, true),
			date('2026-12-25', soc2),
			date('2026-12-30', pci),
			date('2027-01-29', gdpr),
		],
	},
};

/** The functions of n8n that both nodes call. `requests` gets each request. */
export function n8n(parameters, { files = FILES, requests = [], ...more } = {}) {
	return {
		getNode: () => ({ name: 'comply.wiki', type: 'test', typeVersion: 1, parameters: {} }),
		getNodeParameter: (name) => parameters[name],
		getTimezone: () => 'Etc/UTC',
		getInputData: () => [{ json: {} }],
		continueOnFail: () => false,
		helpers: {
			async httpRequest(request) {
				requests.push(request);
				const name = request.url.replace(`${URL_OF}/api/`, '').replace('.json', '');
				if (files instanceof Error) throw files;
				return files[name];
			},
			returnJsonArray: (data) =>
				[data].flat().map((entry) => (entry.json ? { ...entry } : { json: entry })),
			constructExecutionMetaData: (items, { itemData }) =>
				items.map((item) => ({ ...item, pairedItem: itemData })),
			...more.helpers,
		},
		...more.context,
	};
}
