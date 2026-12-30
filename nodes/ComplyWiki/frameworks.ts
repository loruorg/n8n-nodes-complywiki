import { NodeOperationError, type INodeProperties, type INodePropertyOptions } from 'n8n-workflow';

import { openSite, type Context, type Framework } from './site';

export const frameworkField: INodeProperties = {
	displayName: 'Framework Name or ID',
	name: 'framework',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getFrameworks' },
	default: '',
	required: true,
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

/** The field for one or more frameworks, in both nodes. */
export const frameworksField: INodeProperties = {
	displayName: 'Framework Names or IDs',
	name: 'frameworks',
	type: 'multiOptions',
	typeOptions: { loadOptionsMethod: 'getFrameworks' },
	default: [],
	description:
		'Empty means all. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The entries of a field with one or more values. An expression can give a list or a text with commas. */
export function words(value: unknown): string[] {
	const list = Array.isArray(value) ? value : String(value ?? '').split(',');
	return list.map((entry) => String(entry).trim()).filter((entry) => entry !== '');
}

/** The frameworks with these names. A name is the slug or the designation: 'pci-dss' or 'PCI DSS'. */
export function pick(
	context: Context,
	all: Framework[],
	names: string[],
	itemIndex?: number,
): Framework[] {
	const found = names.map((name) => {
		const framework = all.find(
			({ slug, designation }) => key(slug) === key(name) || key(designation) === key(name),
		);
		if (framework) return framework;
		throw new NodeOperationError(
			context.getNode(),
			`comply.wiki has no framework with the name '${name}'`,
			{ itemIndex, description: `Use one of these: ${all.map(({ slug }) => slug).join(', ')}.` },
		);
	});
	return [...new Set(found)];
}

/** The options of the framework fields, in the order of the site. */
export async function frameworkOptions(context: Context): Promise<INodePropertyOptions[]> {
	const all = await openSite(context).frameworks();
	return all.map(({ slug, designation, fullName }) => ({
		name: designation,
		value: slug,
		description: String(fullName ?? ''),
	}));
}
