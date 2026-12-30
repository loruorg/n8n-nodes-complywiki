// Starts a real n8n with the built package in Docker, and a small client for its internal API.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NAME = 'n8n-nodes-complywiki';
const OWNER = { email: 'owner@example.com', password: 'Password1234' };

/** Repeats a check until it returns a value. */
export async function until(what, check, seconds = 30) {
	const end = Date.now() + seconds * 1000;
	do {
		const value = await check();
		if (value) return value;
		await sleep(250);
	} while (Date.now() < end);
	return assert.fail(`No result in ${seconds} s: ${what}`);
}

export const freePort = () =>
	new Promise((resolve) => {
		const server = createServer().listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			server.close(() => resolve(port));
		});
	});

/** Starts one version of n8n. With `clock`, the test can move its clock. */
export async function start(version, { clock = false } = {}) {
	const folder = await mkdtemp(join(tmpdir(), 'n8n-complywiki-'));
	const nodes = join(folder, 'n8n', 'nodes');
	const target = join(nodes, 'node_modules', NAME);
	await mkdir(target, { recursive: true });
	await mkdir(join(folder, 'clock'));
	await chmod(folder, 0o755);
	await Promise.all([
		cp(join(ROOT, 'dist'), join(target, 'dist'), { recursive: true }),
		cp(join(ROOT, 'package.json'), join(target, 'package.json')),
		cp(join(ROOT, 'test', 'clock.cjs'), join(folder, 'clock', 'clock.cjs')),
		writeFile(join(folder, 'clock', 'offset'), '0'),
		writeFile(
			join(nodes, 'package.json'),
			JSON.stringify({ name: 'installed-nodes', private: true, dependencies: { [NAME]: '*' } }),
		),
	]);
	const [port, broker] = [await freePort(), await freePort()];
	const env = {
		HOME: '/home/node',
		N8N_PORT: port,
		N8N_LISTEN_ADDRESS: '127.0.0.1',
		N8N_RUNNERS_BROKER_PORT: broker,
		N8N_DIAGNOSTICS_ENABLED: false,
		N8N_VERSION_NOTIFICATIONS_ENABLED: false,
		N8N_SECURE_COOKIE: false,
		N8N_COMMUNITY_PACKAGES_ALLOW_TOOL_USAGE: true,
		EXECUTIONS_DATA_PRUNE: false,
		GENERIC_TIMEZONE: 'Etc/UTC',
		...(clock && { NODE_OPTIONS: '--require /clock/clock.cjs' }),
	};
	const container = `n8n-complywiki-${randomUUID().slice(0, 8)}`;
	// The process runs as the owner of the folder.
	const { uid, gid } = process.getuid
		? { uid: process.getuid(), gid: process.getgid() }
		: { uid: 1000, gid: 1000 };
	await exec('docker', [
		...['run', '-d', '--label', 'fleet=1', '--network', 'host', '--name', container],
		...['-u', `${uid}:${gid}`],
		...Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
		...['-v', `${join(folder, 'n8n')}:/home/node/.n8n`, '-v', `${join(folder, 'clock')}:/clock`],
		`docker.n8n.io/n8nio/n8n:${version}`,
	]);
	const url = `http://127.0.0.1:${port}`;
	const ready = () =>
		until(
			'n8n is up',
			async () => {
				const answer = await fetch(`${url}/rest/settings`).catch(() => null);
				return answer?.ok && (await answer.text()).includes('"data"');
			},
			90,
		);
	return {
		url,
		ready,
		connect: () => connect(url),
		docker: async (command, ...args) => (await exec('docker', [command, ...args])).stdout,
		container,
		restart: async () => {
			await exec('docker', ['restart', '-t', '5', container]);
			await ready();
		},
		/** Sets the clock of n8n. It then goes on at the normal speed. */
		setClock: async (time) => {
			await writeFile(join(folder, 'clock', 'offset'), String(Date.parse(time) - Date.now()));
			await sleep(300);
		},
		log: async () => {
			const { stdout, stderr } = await exec('docker', ['logs', container]);
			return stdout + stderr;
		},
		stop: async () => {
			await exec('docker', ['rm', '-f', container]);
			await rm(folder, { recursive: true, force: true });
		},
	};
}

export async function connect(url) {
	let cookie = '';
	async function call(method, path, body, { allowed = [] } = {}) {
		const response = await fetch(`${url}/rest${path}`, {
			method,
			headers: { 'content-type': 'application/json', cookie, 'browser-id': 'test' },
			body: body && JSON.stringify(body),
		});
		const text = await response.text();
		if (allowed.includes(response.status)) return null;
		assert.ok(response.ok, `${method} ${path}: ${response.status} ${text.slice(0, 500)}`);
		const set = response.headers.getSetCookie().map((value) => value.split(';')[0]);
		if (set.length > 0) cookie = set.join('; ');
		return JSON.parse(text).data;
	}

	const names = { firstName: 'Test', lastName: 'Owner' };
	const isNew = await call('POST', '/owner/setup', { ...OWNER, ...names }, { allowed: [400] });
	if (!isNew) await call('POST', '/login', { ...OWNER, emailOrLdapLoginId: OWNER.email });

	async function create(name, nodes, connections) {
		const settings = { executionOrder: 'v1', saveDataSuccessExecution: 'all', timezone: 'Etc/UTC' };
		return await call('POST', '/workflows', { name, nodes, connections, settings, active: false });
	}
	async function setActive(id, active) {
		const { versionId } = await call('GET', `/workflows/${id}`);
		const path = `/workflows/${id}/${active ? 'activate' : 'deactivate'}`;
		// n8n 1 has no such request.
		(await call('POST', path, { versionId }, { allowed: [404] })) ??
			(await call('PATCH', `/workflows/${id}`, { active, versionId }));
	}

	// One workflow at a time, because n8n 1 mixes parallel transactions of SQLite.
	let queue = Promise.resolve();
	function inTurn(action) {
		const result = queue.then(action);
		queue = result.catch(() => {});
		return result;
	}

	return {
		call,
		credential: async (type, data) => {
			const body = { name: type, type, data };
			const { id } = await inTurn(() => call('POST', '/credentials', body));
			return { id, name: type };
		},
		create: (...args) => inTurn(() => create(...args)),
		setActive: (...args) => inTurn(() => setActive(...args)),
		/** The finished executions of a workflow with the output of a node, oldest first. */
		async executions(workflowId, node) {
			const filter = encodeURIComponent(JSON.stringify({ workflowId }));
			const { results } = await call('GET', `/executions?filter=${filter}&limit=100`);
			const full = results
				.filter(({ status }) => !['new', 'running', 'waiting'].includes(status))
				.map(async ({ id, status }) => {
					const { data } = await call('GET', `/executions/${id}`);
					const { resultData } = unflatten(data);
					const items = resultData.runData?.[node]?.[0].data?.main[0] ?? [];
					return { id, status, error: resultData.error, output: items.map(({ json }) => json) };
				});
			return (await Promise.all(full)).sort((a, b) => Number(a.id) - Number(b.id));
		},
	};
}

/** Connects nodes in a row. */
export function row(nodes) {
	const all = nodes.map((node, i) => ({
		id: randomUUID(),
		position: [220 * i, 0],
		typeVersion: 1,
		parameters: {},
		...node,
	}));
	const connections = Object.fromEntries(
		all
			.slice(1)
			.map((node, i) => [all[i].name, { main: [[{ node: node.name, type: 'main', index: 0 }]] }]),
	);
	return [all, connections];
}

/** n8n saves an execution as a flat array, where a text is the index of another entry. */
function unflatten(data) {
	const entries = JSON.parse(data);
	const read = (value) => (typeof value === 'string' ? resolve(Number(value)) : value);
	const cache = new Map();
	function resolve(index) {
		if (cache.has(index)) return cache.get(index);
		const entry = entries[index];
		if (typeof entry !== 'object' || entry === null) return entry;
		const result = Array.isArray(entry) ? [] : {};
		cache.set(index, result);
		for (const [key, value] of Object.entries(entry)) result[key] = read(value);
		return result;
	}
	return resolve(0);
}
