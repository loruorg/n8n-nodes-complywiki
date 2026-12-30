import type { INodeProperties } from 'n8n-workflow';

import { clock, daysBetween } from './days';
import { frameworksField, pick, words } from './frameworks';
import { limited, limitFields, on, type Operation } from './operation';
import type { ComplianceDate } from './site';

export const dateFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['date'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many dates',
				description: 'Get the compliance dates and deadlines near today, the first one first',
			},
		],
		default: 'getAll',
	},
	{ ...frameworksField, displayOptions: on('date', ['getAll']) },
	{
		displayName: 'Days Ahead',
		name: 'daysAhead',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 365,
		description: 'How many days after today to look, in the time zone of the workflow',
		displayOptions: on('date', ['getAll']),
	},
	{
		displayName: 'Days Back',
		name: 'daysBack',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 0,
		description: 'How many days before today to look. 0 leaves out the dates that passed.',
		displayOptions: on('date', ['getAll']),
	},
	...limitFields('date'),
];

/** A date as the node gives it, with the days that are left. A date that passed has a negative number. */
export function dateItem(entry: ComplianceDate, today: string) {
	return {
		framework: entry.designation,
		slug: entry.slug,
		date: entry.date,
		daysUntil: daysBetween(today, entry.date),
		label: entry.label,
		tentative: entry.tentative,
		url: entry.url,
	};
}

export const dateOperations: Record<string, Operation> = {
	async getAll(call) {
		const { context, item, site, all } = call;
		const ahead = context.getNodeParameter('daysAhead', item) as number;
		const back = context.getNodeParameter('daysBack', item) as number;
		const names = words(context.getNodeParameter('frameworks', item));
		const picked = pick(context, all, names, item).map(({ slug }) => slug);
		const { today } = clock(context.getTimezone());
		const dates = (await site.dates())
			.filter(({ slug }) => picked.length === 0 || picked.includes(slug))
			.map((entry) => dateItem(entry, today))
			.filter(({ daysUntil }) => daysUntil <= ahead && daysUntil >= -back)
			.sort((a, b) => a.daysUntil - b.daysUntil);
		return limited(call, dates);
	},
};
