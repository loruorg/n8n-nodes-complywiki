import type { INodeProperties } from 'n8n-workflow';

import { frameworkField, pick } from './frameworks';
import { on, type Operation } from './operation';

export const checklistFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['checklist'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get a checklist',
				description:
					'Get the compliance checklist of a framework, with one result for each checklist item',
			},
		],
		default: 'get',
	},
	{ ...frameworkField, displayOptions: on('checklist', ['get']) },
	{
		displayName: 'Items',
		name: 'kind',
		type: 'options',
		options: [
			{ name: 'All', value: 'all' },
			{
				name: 'Incident Steps',
				value: 'incident',
				description: 'What to do when something went wrong, such as a data breach',
			},
			{
				name: 'Standing Work',
				value: 'checklist',
				description: 'What must be in place, without the incident steps',
			},
		],
		default: 'all',
		description: 'Which part of the checklist to get',
		displayOptions: on('checklist', ['get']),
	},
	{
		displayName: 'Severity',
		name: 'severity',
		type: 'options',
		options: [
			{ name: 'Any', value: 'any', description: 'All items, also the ones without a severity' },
			{ name: 'Caution', value: 'caution', description: 'Only the items marked as a caution' },
			{ name: 'Warning', value: 'warning', description: 'Only the items marked as a warning' },
		],
		default: 'any',
		description: 'The mark of the item on comply.wiki. A warning is more serious than a caution.',
		displayOptions: on('checklist', ['get']),
	},
];

export const checklistOperations: Record<string, Operation> = {
	async get({ context, item, site, all }) {
		const name = context.getNodeParameter('framework', item) as string;
		const kind = context.getNodeParameter('kind', item) as string;
		const severity = context.getNodeParameter('severity', item) as string;
		const [framework] = pick(context, all, [name], item);
		const { procedures } = await site.page(framework.slug);
		return procedures
			.filter((procedure) => kind === 'all' || procedure.kind === kind)
			.flatMap((procedure) =>
				procedure.items
					.filter((entry) => severity === 'any' || entry.severity === severity)
					.map((entry) => ({
						framework: framework.designation,
						section: procedure.title,
						item: entry.item,
						response: entry.response,
						cite: entry.cite ?? null,
						severity: entry.severity ?? null,
						detail: entry.detail ?? null,
						url: entry.url,
						sectionNotes: procedure.notes ?? [],
						slug: framework.slug,
						id: entry.id,
						kind: procedure.kind,
					})),
			);
	},
};
