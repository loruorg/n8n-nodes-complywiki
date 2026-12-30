import {
	NodeApiError,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type ITriggerFunctions,
	type JsonObject,
} from 'n8n-workflow';

export type Context = IExecuteFunctions | ILoadOptionsFunctions | ITriggerFunctions;

export const VERSION = '1.0.0';

const SITE = 'https://comply.wiki';
const TIMEOUT_MS = 20_000;

/** A framework in the list. Its page has more fields. */
export type Framework = IDataObject & {
	slug: string;
	designation: string;
	url: string;
};

export type Kind = 'checklist' | 'incident';

export interface ChecklistEntry {
	id: string;
	item: string;
	response: string;
	cite?: string;
	severity?: string;
	detail?: string;
	url: string;
}

/** A remark that changes how the items of a section apply. The body is Markdown. */
export interface Note {
	kind: string;
	title?: string;
	body: string;
}

export interface Procedure {
	id: string;
	title: string;
	kind: Kind;
	items: ChecklistEntry[];
	notes?: Note[];
}

export type FrameworkPage = Framework & { procedures: Procedure[] };

export interface Control {
	id: string;
	label: string;
	family: string;
	gloss: string;
	frameworks: Array<{ slug: string; cite: string; item?: string }>;
}

export interface ComplianceDate {
	date: string;
	label: string;
	tentative: boolean;
	slug: string;
	designation: string;
	url: string;
}

export interface Site {
	frameworks(): Promise<Framework[]>;
	page(slug: string): Promise<FrameworkPage>;
	controls(): Promise<Control[]>;
	dates(): Promise<ComplianceDate[]>;
}

/** The data of comply.wiki. Each file is read once, also when many input items need it. */
export function openSite(context: Context): Site {
	const files = new Map<string, Promise<unknown>>();
	async function read<T>(name: string, list: string): Promise<T> {
		const file = files.get(name) ?? download(context, `${SITE}/api/${name}.json`, list);
		files.set(name, file);
		return (await file) as T;
	}
	return {
		frameworks: async () =>
			(await read<{ frameworks: Framework[] }>('frameworks', 'frameworks')).frameworks,
		page: async (slug) => await read<FrameworkPage>(slug, 'procedures'),
		controls: async () => (await read<{ controls: Control[] }>('crosswalk', 'controls')).controls,
		dates: async () => (await read<{ dates: ComplianceDate[] }>('deadlines', 'dates')).dates,
	};
}

/** Reads a JSON file that has a list with the name `list`. */
async function download(context: Context, url: string, list: string): Promise<unknown> {
	let answer: unknown;
	try {
		answer = await context.helpers.httpRequest({
			url,
			json: true,
			timeout: TIMEOUT_MS,
			headers: { 'User-Agent': `comply-wiki-n8n/${VERSION}` },
		});
	} catch (error) {
		const failure = new NodeApiError(context.getNode(), error as JsonObject);
		const { message, response } = error as { message?: string; response?: { status?: number } };
		const status = response?.status ?? Number(failure.httpCode);
		// Set here, because n8n ignores the options for an error that it wrapped before.
		failure.message =
			status >= 300 ? `comply.wiki answered with status ${status}` : 'comply.wiki does not answer';
		failure.description = `Check that n8n can open ${url}, then try again. ${message ?? ''}`.trim();
		throw failure;
	}
	if (!Array.isArray((answer as IDataObject | null)?.[list])) {
		throw new NodeOperationError(context.getNode(), 'The answer is not from comply.wiki', {
			description: `Check that a proxy or a firewall does not change the answer of ${url}.`,
		});
	}
	return answer;
}
