import type { INodeProperties } from 'n8n-workflow';

import { frameworksField, pick, words } from './frameworks';
import { limited, limitFields, on, type Operation } from './operation';

export const sharedControlFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['sharedControl'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many shared controls',
				description:
					'Get the controls that more than one compliance framework asks for, most shared first',
			},
		],
		default: 'getAll',
	},
	{ ...frameworksField, displayOptions: on('sharedControl', ['getAll']) },
	...limitFields('sharedControl'),
];

export const sharedControlOperations: Record<string, Operation> = {
	async getAll(call) {
		const { context, item, site, all } = call;
		const names = words(context.getNodeParameter('frameworks', item));
		const picked = pick(context, all, names, item).map(({ slug }) => slug);
		// One framework shares nothing with itself, so it is compared with all of them.
		const compared = picked.length > 1 ? picked : all.map(({ slug }) => slug);
		const bySlug = new Map(all.map((framework) => [framework.slug, framework]));

		const controls = (await site.controls())
			.filter((control) => {
				const [only] = picked;
				return picked.length !== 1 || control.frameworks.some(({ slug }) => slug === only);
			})
			.map(({ id, label, family, gloss, frameworks }) => {
				const sharing = frameworks.flatMap(({ slug, cite, item: entry }) => {
					const framework = bySlug.get(slug);
					if (!framework || !compared.includes(slug)) return [];
					const url = entry ? `${framework.url}#${slug}--${entry}` : framework.url;
					return [{ framework: framework.designation, slug, cite, item: entry ?? null, url }];
				});
				return { id, label, family, gloss, sharedBy: sharing.length, frameworks: sharing };
			})
			.filter(({ sharedBy }) => sharedBy > 1)
			.sort((a, b) => b.sharedBy - a.sharedBy);
		return limited(call, controls);
	},
};
