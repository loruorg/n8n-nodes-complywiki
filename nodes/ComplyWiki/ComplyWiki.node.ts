import {
	NodeConnectionTypes,
	NodeOperationError,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

import { checklistFields, checklistOperations } from './checklist';
import { dateFields, dateOperations } from './date';
import { frameworkFields, frameworkOperations } from './framework';
import { frameworkOptions } from './frameworks';
import type { Operation } from './operation';
import { sharedControlFields, sharedControlOperations } from './sharedControl';
import { openSite } from './site';

const OPERATIONS: Record<string, Record<string, Operation>> = {
	checklist: checklistOperations,
	date: dateOperations,
	framework: frameworkOperations,
	sharedControl: sharedControlOperations,
};

export class ComplyWiki implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'comply.wiki',
		name: 'complyWiki',
		icon: {
			light: 'file:../../icons/complywiki.svg',
			dark: 'file:../../icons/complywiki.dark.svg',
		},
		group: ['input'],
		version: 1,
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description:
			'Get checklists, shared controls and dates of SOC 2, ISO 27001, GDPR, HIPAA, PCI DSS and other compliance frameworks',
		defaults: { name: 'comply.wiki' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Checklist',
						value: 'checklist',
						description: 'What a framework asks for, item by item',
					},
					{ name: 'Date', value: 'date', description: 'When a rule starts, changes or ends' },
					{
						name: 'Framework',
						value: 'framework',
						description: 'Who it applies to, what it costs and how long it takes',
					},
					{
						name: 'Shared Control',
						value: 'sharedControl',
						description: 'Work that counts for more than one framework',
					},
				],
				default: 'checklist',
			},
			...checklistFields,
			...dateFields,
			...frameworkFields,
			...sharedControlFields,
		],
	};

	methods = {
		loadOptions: {
			async getFrameworks(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await frameworkOptions(this);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const run = OPERATIONS[resource][operation];
		const site = openSite(this);

		const output: INodeExecutionData[] = [];
		for (let item = 0; item < this.getInputData().length; item++) {
			try {
				const all = await site.frameworks();
				const entries = [await run({ context: this, item, site, all })].flat();
				// Not with returnJsonArray: it takes the field `json` of a framework for the item itself.
				output.push(...entries.map((json) => ({ json, pairedItem: { item } })));
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: item });
				}
				output.push({ json: { error: (error as Error).message }, pairedItem: { item } });
			}
		}
		return [output];
	}
}
