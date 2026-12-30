import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';

import type { Framework, Site } from './site';

/** Where an operation runs: the node, one input item, and the site with its list of frameworks. */
export interface Call {
	context: IExecuteFunctions;
	item: number;
	site: Site;
	all: Framework[];
}

/** Runs one operation for one input item. An array becomes one output item for each entry. */
export type Operation = (call: Call) => Promise<IDataObject | IDataObject[]>;

/** Shows a field only for these operations of a resource. */
export const on = (
	resource: string,
	operation: string[],
	more: Record<string, boolean[]> = {},
): INodeProperties['displayOptions'] => ({
	show: { resource: [resource], operation, ...more },
});

export const limitFields = (resource: string): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: on(resource, ['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: on(resource, ['getAll'], { returnAll: [false] }),
	},
];

/** The first entries of a list, up to the limit in the node. */
export function limited<T>({ context, item }: Call, list: T[]): T[] {
	if (context.getNodeParameter('returnAll', item) as boolean) return list;
	return list.slice(0, context.getNodeParameter('limit', item) as number);
}
