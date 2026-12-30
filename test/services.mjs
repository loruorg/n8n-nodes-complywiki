// Stubs of the services that the templates and the agent call: GitHub, Jira and a model.

import { createServer } from 'node:http';

import { freePort } from './n8n.mjs';

async function serve(answer) {
	const port = await freePort();
	const server = createServer(async (request, response) => {
		let text = '';
		for await (const chunk of request) text += chunk;
		const url = new URL(request.url, 'http://localhost');
		const [status, body] = answer(request.method, url, text ? JSON.parse(text) : {});
		response.writeHead(status, { 'content-type': 'application/json' });
		response.end(JSON.stringify(body));
	});
	await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
	return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

/** The issues of one repository, in pages as GitHub gives them. */
export async function github() {
	const issues = [];
	const server = await serve((method, url, body) => {
		if (!/^\/repos\/[^/]+\/[^/]+\/issues$/.test(url.pathname))
			return [404, { message: 'Not Found' }];
		if (method === 'POST') {
			const labels = (body.labels ?? []).map((name) => ({ name }));
			issues.push({ number: issues.length + 1, state: 'open', ...body, labels });
			return [201, issues.at(-1)];
		}
		const query = (name, other) => url.searchParams.get(name) ?? other;
		const size = Number(query('per_page', 30));
		const page = Number(query('page', 1));
		const state = query('state', 'open');
		const wanted = query('labels', '').split(',').filter(Boolean);
		const found = issues
			.filter((issue) => state === 'all' || issue.state === state)
			.filter(({ labels }) => wanted.every((name) => labels.some((label) => label.name === name)));
		return [200, found.slice((page - 1) * size, page * size)];
	});
	return { ...server, issues };
}

export async function jira() {
	const issues = [];
	const server = await serve((method, url, body) => {
		if (url.pathname.endsWith('/issuetype')) return [200, [{ id: '10002', subtask: false }]];
		if (method !== 'POST' || !url.pathname.endsWith('/issue')) return [404, {}];
		issues.push(body.fields);
		return [201, { id: String(issues.length), key: `SEC-${issues.length}` }];
	});
	return { ...server, issues };
}

/** A stub of OpenAI's chat completions. It asks for each tool one time, then repeats what the tool said. */
export async function model(values) {
	const server = await serve((_method, _url, { model: name, messages = [], tools = [] }) => {
		const wantsTools = tools.length > 0 && messages.at(-1)?.role !== 'tool';
		const tool_calls = tools.map(({ function: tool }, index) => ({
			id: `call_${index}`,
			type: 'function',
			function: { name: tool.name, arguments: JSON.stringify(values) },
		}));
		const message = wantsTools
			? { role: 'assistant', content: null, tool_calls }
			: { role: 'assistant', content: String(messages.at(-1)?.content) };
		const finish_reason = wantsTools ? 'tool_calls' : 'stop';
		const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
		const choices = [{ index: 0, message, finish_reason }];
		return [
			200,
			{ id: 'chatcmpl-1', object: 'chat.completion', created: 1, model: name, choices, usage },
		];
	});
	return server;
}
