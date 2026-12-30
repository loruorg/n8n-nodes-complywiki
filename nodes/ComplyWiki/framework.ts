import type { INodeProperties } from 'n8n-workflow';

import { frameworkField, pick } from './frameworks';
import { limited, limitFields, on, type Operation } from './operation';

export const frameworkFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['framework'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get a framework',
				description:
					'Get who a compliance framework applies to, its costs, its schedule, its dates and its sources',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many frameworks',
				description: 'Get the list of compliance frameworks, with when each one applies',
			},
		],
		default: 'get',
	},
	{ ...frameworkField, displayOptions: on('framework', ['get']) },
	{
		displayName: 'Include Checklist',
		name: 'includeChecklist',
		type: 'boolean',
		default: false,
		description:
			'Whether to add the checklist, in the field procedures. For one item each, use the Checklist resource.',
		displayOptions: on('framework', ['get']),
	},
	...limitFields('framework'),
];

export const frameworkOperations: Record<string, Operation> = {
	async get({ context, item, site, all }) {
		const name = context.getNodeParameter('framework', item) as string;
		const [{ slug }] = pick(context, all, [name], item);
		const { procedures, ...page } = await site.page(slug);
		const withChecklist = context.getNodeParameter('includeChecklist', item) as boolean;
		return withChecklist ? { ...page, procedures } : page;
	},

	async getAll(call) {
		return limited(call, call.all);
	},
};
