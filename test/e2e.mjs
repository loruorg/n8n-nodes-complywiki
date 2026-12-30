// Tests the installed package in a running n8n, with the live data of comply.wiki.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { row, until } from './n8n.mjs';
import { github, jira, model } from './services.mjs';

const read = async (name) => (await fetch(`https://comply.wiki/api/${name}.json`)).json();
const TODAY = () => new Date().toISOString().slice(0, 10);
const daysUntil = (date) => (Date.parse(date) - Date.parse(TODAY())) / 86_400_000;

export async function tests(server) {
	const n8n = await server.connect();

	const node = (resource, operation, parameters = {}) => ({
		name: `${resource} ${operation}`,
		type: 'n8n-nodes-complywiki.complyWiki',
		parameters: { resource, operation, ...parameters },
	});

	/** A webhook that starts a workflow and answers with the items of its last node. */
	function webhook() {
		const path = randomUUID();
		const start = async (items = [{}]) => {
			const response = await until('the webhook', async () => {
				const answer = await fetch(`${server.url}/webhook/${path}`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ items }),
				});
				return answer.status !== 404 && answer;
			});
			const text = await response.text();
			return { ok: response.ok, items: response.ok && text ? JSON.parse(text) : [] };
		};
		const parameters = { path, httpMethod: 'POST', responseMode: 'lastNode' };
		return {
			start,
			node: {
				name: 'Webhook',
				type: 'n8n-nodes-base.webhook',
				typeVersion: 2,
				webhookId: path,
				parameters: { ...parameters, responseData: 'allEntries' },
			},
		};
	}

	/** Runs a node for the given items. */
	async function run(target, items = [{}]) {
		const hook = webhook();
		const split = {
			name: 'Split',
			type: 'n8n-nodes-base.splitOut',
			parameters: { fieldToSplitOut: 'body.items', options: {} },
		};
		const { id } = await n8n.create(`Test ${target.name}`, ...row([hook.node, split, target]));
		await n8n.setActive(id, true);
		const answer = await hook.start(items);
		if (answer.ok) return answer.items;
		const [execution] = await until('the failure', async () => {
			const found = await n8n.executions(id, target.name);
			return found.length > 0 && found;
		});
		return { failed: execution.error };
	}

	/** Imports a template with some changes, and returns a way to run it again and again. */
	async function template(file, changes) {
		const text = await readFile(new URL(`../templates/${file}.json`, import.meta.url), 'utf8');
		const { name, nodes, connections } = JSON.parse(text);
		assert.ok(
			nodes.every(({ credentials }) => !credentials),
			`${file} has credentials`,
		);
		const hook = webhook();
		const { name: _name, ...start } = hook.node;
		const all = nodes.map((entry) => {
			if (entry.type === 'n8n-nodes-base.manualTrigger') return { ...entry, ...start };
			const { parameters, ...more } = changes[entry.name] ?? {};
			return { ...entry, parameters: { ...entry.parameters, ...parameters }, ...more };
		});
		const { id } = await n8n.create(name, all, connections);
		await n8n.setActive(id, true);
		return { id, start: hook.start };
	}

	const byId = (value) => ({ __rl: true, mode: 'id', value });
	const byName = (value) => ({ __rl: true, mode: 'name', value });

	return {
		async checklist() {
			const page = await read('soc-2');
			const items = await run(node('checklist', 'get', { framework: 'soc-2' }));
			assert.equal(items.length, page.itemCount);
			const [first] = page.procedures;
			assert.equal(items[0].section, first.title);
			assert.equal(items[0].url, first.items[0].url);
			const notes = page.procedures.flatMap((part) => part.items.map(() => part.notes ?? []));
			assert.deepEqual(
				items.map(({ sectionNotes }) => sectionNotes),
				notes,
			);

			const some = { framework: '={{ $json.name }}', kind: 'incident', severity: 'warning' };
			const found = await run(node('checklist', 'get', some), [{ name: 'GDPR' }, { name: 'soc2' }]);
			assert.deepEqual([...new Set(found.map(({ slug }) => slug))], ['gdpr', 'soc-2']);
			assert.ok(found.every(({ kind }) => kind === 'incident'));
			assert.ok(found.every(({ severity }) => severity === 'warning'));
		},

		async frameworks() {
			const { frameworks } = await read('frameworks');
			const items = await run(node('framework', 'getAll', { returnAll: true }));
			assert.deepEqual(items, frameworks);
			const [one] = await run(node('framework', 'get', { framework: 'hipaa' }));
			assert.equal(one.designation, 'HIPAA');
			assert.ok(one.facts.length > 0 && one.sources.length > 0 && !one.procedures);

			const options = await n8n.call('POST', '/dynamic-node-parameters/options', {
				path: 'parameters.framework',
				nodeTypeAndVersion: { name: 'n8n-nodes-complywiki.complyWiki', version: 1 },
				methodName: 'getFrameworks',
				currentNodeParameters: {},
			});
			assert.deepEqual(
				options.map(({ value }) => value),
				frameworks.map(({ slug }) => slug),
			);
		},

		async sharedControls() {
			const { controls } = await read('crosswalk');
			const all = await run(node('sharedControl', 'getAll', { returnAll: true }));
			assert.equal(all.length, controls.length);
			const frameworks = ['soc-2', 'iso-27001', 'gdpr'];
			const items = await run(node('sharedControl', 'getAll', { frameworks, returnAll: true }));
			const counts = items.map(({ sharedBy }) => sharedBy);
			assert.deepEqual(
				counts,
				[...counts].sort((a, b) => b - a),
			);
			assert.ok(counts[0] === 3 && counts.at(-1) >= 2);
			const slugs = items.flatMap((item) => item.frameworks.map(({ slug }) => slug));
			assert.deepEqual([...new Set(slugs)].sort(), [...frameworks].sort());
		},

		async dates() {
			const { dates } = await read('deadlines');
			const inside = ({ date }) => daysUntil(date) >= -400 && daysUntil(date) <= 200;
			const window = { daysAhead: 200, daysBack: 400, returnAll: true };
			const items = await run(node('date', 'getAll', window));
			assert.equal(items.length, dates.filter(inside).length);
			assert.ok(items.length > 0);
			assert.ok(items.every((item) => item.daysUntil === daysUntil(item.date)));
		},

		async refusals() {
			const { failed } = await run(node('checklist', 'get', { framework: 'sox' }));
			assert.match(failed.message, /no framework with the name 'sox'/);
			assert.match(failed.description, /soc-2, iso-27001/);
			const passed = { ...node('checklist', 'get', { framework: 'sox' }) };
			const [item] = await run({ ...passed, onError: 'continueRegularOutput' });
			assert.match(item.error, /no framework/);
		},

		async agentTool() {
			const stub = await model({ framework: 'PCI DSS' });
			const data = { apiKey: 'none', url: `${stub.url}/v1`, header: false };
			const credentials = { openAiApi: await n8n.credential('openAiApi', data) };
			const hook = webhook();
			const nodes = [
				hook.node,
				{
					name: 'Agent',
					type: '@n8n/n8n-nodes-langchain.agent',
					typeVersion: 2,
					parameters: { promptType: 'define', text: 'What does PCI DSS cost?', options: {} },
				},
				{
					name: 'Model',
					type: '@n8n/n8n-nodes-langchain.lmChatOpenAi',
					typeVersion: 1.2,
					parameters: { model: byId('gpt-4o-mini'), options: {} },
					credentials,
				},
				{
					name: 'comply.wiki',
					type: 'n8n-nodes-complywiki.complyWikiTool',
					typeVersion: 1,
					parameters: {
						resource: 'framework',
						operation: 'get',
						framework: "={{ $fromAI('framework', 'The framework, such as SOC 2', 'string') }}",
					},
				},
			].map((entry) => ({ id: randomUUID(), position: [0, 0], ...entry }));
			const to = (type) => ({ [type]: [[{ node: 'Agent', type, index: 0 }]] });
			const connections = {
				Webhook: to('main'),
				Model: to('ai_languageModel'),
				'comply.wiki': to('ai_tool'),
			};
			const { id } = await n8n.create('Agent', nodes, connections);
			await n8n.setActive(id, true);
			const { items } = await hook.start();
			assert.match(JSON.stringify(items), /https:\/\/comply\.wiki\/pci-dss/);
			stub.close();
		},

		async githubTemplate() {
			const stub = await github();
			const data = { server: stub.url, user: 'test', accessToken: 'none' };
			const credentials = { githubApi: await n8n.credential('githubApi', data) };
			const repo = { owner: byName('test'), repository: byName('security') };
			const change = { parameters: repo, credentials };
			const changes = { 'Issues so far': change, 'Create issue': change };
			const { start } = await template('github-issue-for-each-soc-2-item', changes);
			const { procedures } = await read('soc-2');
			const wanted = procedures
				.filter(({ kind }) => kind === 'checklist')
				.flatMap(({ items }) => items);

			assert.ok((await start()).ok);
			assert.equal(stub.issues.length, wanted.length);
			const [first] = stub.issues;
			assert.equal(first.title, `SOC 2: ${wanted[0].item}`);
			assert.ok(first.body.endsWith(`\n\n${wanted[0].url}`), first.body);
			assert.ok(first.body.includes(`Required state: ${wanted[0].response}`));

			// A second run adds nothing, also when an issue is closed. A lost issue comes again.
			first.state = 'closed';
			assert.ok((await start()).ok);
			assert.equal(stub.issues.length, wanted.length);
			const [lost] = stub.issues.splice(3, 1);
			await start();
			assert.equal(stub.issues.length, wanted.length);
			assert.equal(stub.issues.at(-1).title, lost.title);
			stub.close();
		},

		async jiraTemplate() {
			const stub = await jira();
			const data = { domain: stub.url, email: 'test@example.com', apiToken: 'none' };
			const change = {
				parameters: { project: byId('10001'), issueType: byId('10002') },
				credentials: {
					jiraSoftwareCloudApi: await n8n.credential('jiraSoftwareCloudApi', data),
				},
			};
			const { start } = await template('jira-issue-for-each-soc-2-item', {
				'Create issue': change,
			});
			assert.ok((await start()).ok);
			const { procedures } = await read('soc-2');
			const wanted = procedures.filter(({ kind }) => kind === 'checklist');
			assert.equal(stub.issues.length, wanted.flatMap(({ items }) => items).length);
			const [{ summary, project, issuetype, description }] = stub.issues;
			assert.equal(summary, `SOC 2: ${wanted[0].items[0].item}`);
			assert.deepEqual([project.id, issuetype.id], ['10001', '10002']);
			assert.ok(JSON.stringify(description).includes(wanted[0].items[0].url));
			stub.close();
		},

		// Linear and Slack have a fixed address, so other nodes take the place of theirs.
		async linearTemplate() {
			const [{ items }] = (await read('soc-2')).procedures;
			const known = items.slice(0, 2).map(({ url }) => ({ description: `Text\n\n[a](<${url}>)` }));
			const code = { type: 'n8n-nodes-base.code', typeVersion: 2, credentials: undefined };
			const jsCode = `return ${JSON.stringify(known)}.map((json) => ({ json }));`;
			const { start } = await template('linear-issue-for-each-soc-2-item', {
				'Issues so far': { ...code, parameters: { jsCode } },
				'Create issue': { type: 'n8n-nodes-base.noOp', typeVersion: 1 },
			});
			const { items: left } = await start();
			const urls = left.map(({ url }) => url);
			assert.ok(urls.length > 0 && !urls.includes(items[0].url) && !urls.includes(items[1].url));
			assert.ok(urls.includes(items[2].url));
		},

		async slackTemplate() {
			const { dates } = await read('deadlines');
			const next = dates.map(({ date }) => daysUntil(date)).find((days) => days > 0);
			const file = new URL(
				'../templates/slack-message-before-each-compliance-date.json',
				import.meta.url,
			);
			const { nodes } = JSON.parse(await readFile(file, 'utf8'));
			const { text } = nodes.find(({ name }) => name === 'Send message').parameters;
			const { id } = await template('slack-message-before-each-compliance-date', {
				'Before a date': { parameters: { daysBefore: `${next}, 0`, hour: 0 } },
				'Send message': {
					type: 'n8n-nodes-base.set',
					typeVersion: 3.4,
					parameters: {
						assignments: { assignments: [{ id: 'a', name: 'text', type: 'string', value: text }] },
						options: {},
					},
				},
			});
			const [{ status, output }] = await until('the message', async () => {
				const found = await n8n.executions(id, 'Send message');
				return found.length > 0 && found;
			});
			assert.equal(status, 'success');
			const { designation, date, label } = dates.find((entry) => daysUntil(entry.date) === next);
			assert.ok(output[0].text.startsWith(`${designation}, ${date} (`), output[0].text);
			assert.ok(output[0].text.includes(`: ${label}`), output[0].text);
			assert.match(output[0].text, /\nhttps:\/\/comply\.wiki\/[a-z0-9-]+$/);
		},
	};
}
