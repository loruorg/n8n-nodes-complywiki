import {
	NodeConnectionTypes,
	NodeOperationError,
	type ILoadOptionsFunctions,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type ITriggerFunctions,
	type ITriggerResponse,
} from 'n8n-workflow';

import { dateItem } from '../ComplyWiki/date';
import { clock } from '../ComplyWiki/days';
import { frameworkOptions, frameworksField, pick, words } from '../ComplyWiki/frameworks';
import { openSite } from '../ComplyWiki/site';
import { nextNotice, parseDays, takeNotices, type SavedNotices } from './notices';

export class ComplyWikiTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'comply.wiki Trigger',
		name: 'complyWikiTrigger',
		icon: {
			light: 'file:../../icons/complywiki.svg',
			dark: 'file:../../icons/complywiki.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["daysBefore"] + " days before" }}',
		description: 'Starts the workflow some days before a compliance date',
		eventTriggerDescription: '',
		activationMessage: 'The workflow now starts before each compliance date that you chose.',
		defaults: { name: 'comply.wiki Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		properties: [
			frameworksField,
			{
				displayName: 'Days Before',
				name: 'daysBefore',
				type: 'string',
				default: '90, 30, 7',
				required: true,
				placeholder: 'e.g. 90, 30, 7',
				description:
					'How many days before a date the workflow starts. Separate more than one with commas. 0 is the day itself.',
			},
			{
				displayName: 'Hour',
				name: 'hour',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 23, numberPrecision: 0 },
				default: 9,
				required: true,
				description:
					'When to look at the dates, once a day. An hour from 0 to 23, in the time zone of the workflow.',
			},
		],
	};

	methods = {
		loadOptions: {
			async getFrameworks(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await frameworkOptions(this);
			},
		},
	};

	async trigger(this: ITriggerFunctions): Promise<ITriggerResponse> {
		const names = words(this.getNodeParameter('frameworks'));
		const daysBefore = readDays(this);
		const hour = readHour(this);
		const timeZone = this.getTimezone();

		const read = async () => {
			const site = openSite(this);
			const picked = pick(this, await site.frameworks(), names);
			const { today } = clock(timeZone);
			const dates = (await site.dates())
				.filter(({ slug }) => names.length === 0 || picked.some((entry) => entry.slug === slug))
				.map((entry) => dateItem(entry, today))
				.sort((a, b) => a.daysUntil - b.daysUntil);
			return { today, dates };
		};

		if (this.getMode() === 'manual') {
			const manualTriggerFunction = async () => {
				const { dates } = await read();
				const next = dates.find(({ daysUntil }) => daysUntil >= 0);
				if (!next) {
					throw new NodeOperationError(
						this.getNode(),
						'comply.wiki has no date ahead for these frameworks',
						{ description: 'Choose more frameworks, or none for all of them.' },
					);
				}
				const item = { ...next, daysBefore: nextNotice(next.daysUntil, daysBefore) };
				this.emit([this.helpers.returnJsonArray(item)]);
			};
			return { manualTriggerFunction };
		}

		const check = async () => {
			const { today, dates } = await read();
			const saved = this.getWorkflowStaticData('node') as SavedNotices;
			const notices = takeNotices(dates, daysBefore, today, saved);
			if (notices.length > 0) this.emit([this.helpers.returnJsonArray(notices)]);
		};
		// n8n has no memory of a check that it missed, so a start after the hour makes up for it.
		if (clock(timeZone).hour >= hour) await check();
		this.helpers.registerCron({ expression: `0 0 ${hour} * * *` }, () => {
			// n8n then runs the error workflow, and starts this trigger again until the check passes.
			check().catch((error: Error) => this.emitError(error));
		});
		return {};
	}
}

function readDays(context: ITriggerFunctions): number[] {
	try {
		return parseDays(context.getNodeParameter('daysBefore'));
	} catch (error) {
		throw new NodeOperationError(context.getNode(), error as Error, {
			description: 'Enter whole numbers of days with commas between them, such as 90, 30, 7.',
		});
	}
}

function readHour(context: ITriggerFunctions): number {
	const hour = Number(context.getNodeParameter('hour'));
	if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
	throw new NodeOperationError(context.getNode(), `'Hour' has the value '${hour}'`, {
		description: 'Enter a whole number from 0 to 23.',
	});
}
