import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { buildCreateFormBody, buildListQuery, isUuid } from './builders';
import {
	accountOperations,
	conversationFields,
	conversationOperations,
	formFields,
	formOperations,
	resourceProperty,
	withdrawalFields,
	withdrawalOperations,
} from './descriptions';
import { rewuuApiRequest, rewuuApiRequestAllItems } from './GenericFunctions';
import {
	getForms,
	getNameFormats,
	getOpeningQuestionLanguages,
	getRuleSets,
	getTones,
} from './loadOptions';

/** The page size Rewuu allows for each list, so a full page is read each time. */
const PAGE_SIZE: Record<string, number> = { '/forms': 100, '/conversations': 50, '/withdrawals': 50 };

/** Every page of a list endpoint, for one input item. */
async function readPages(
	context: IExecuteFunctions,
	endpoint: string,
	query: IDataObject,
	itemIndex: number,
): Promise<IDataObject[]> {
	const returnAll = context.getNodeParameter('returnAll', itemIndex, false) as boolean;
	const limit = returnAll ? 0 : (context.getNodeParameter('limit', itemIndex, 50) as number);
	return rewuuApiRequestAllItems.call(
		context,
		endpoint,
		query,
		returnAll,
		limit,
		PAGE_SIZE[endpoint] ?? 50,
	);
}

export class Rewuu implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Rewuu',
		name: 'rewuu',
		icon: { light: 'file:rewuu.svg', dark: 'file:rewuu.dark.svg' },
		group: ['output'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Make and read Rewuu Feedback Forms, and read the conversations they brought in',
		defaults: { name: 'Rewuu' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'rewuuApi', required: true }],
		properties: [
			resourceProperty,
			...accountOperations,
			...formOperations,
			...formFields,
			...conversationOperations,
			...conversationFields,
			...withdrawalOperations,
			...withdrawalFields,
		],
	};

	methods = {
		loadOptions: {
			getForms,
			getOpeningQuestionLanguages,
			getTones,
			getNameFormats,
			getRuleSets,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const resource = this.getNodeParameter('resource', itemIndex) as string;
				const operation = this.getNodeParameter('operation', itemIndex) as string;

				if (resource === 'account' && operation === 'get') {
					const business = await rewuuApiRequest.call(this, 'GET', '/me');
					returnData.push({ json: business, pairedItem: { item: itemIndex } });
					continue;
				}

				if (resource === 'form') {
					if (operation === 'create') {
						const requestId = String(this.getNodeParameter('requestId', itemIndex, '') ?? '').trim();
						if (requestId !== '' && !isUuid(requestId)) {
							throw new NodeOperationError(
								this.getNode(),
								'Request ID must be a UUID, such as 3f1b7c2e-6a4d-4c1f-9b2e-5d8a7c6b4e10.',
								{ itemIndex },
							);
						}

						const additional = this.getNodeParameter(
							'additionalFields',
							itemIndex,
							{},
						) as IDataObject;

						const body = buildCreateFormBody({
							name: this.getNodeParameter('name', itemIndex, ''),
							purpose: this.getNodeParameter('purpose', itemIndex, ''),
							...additional,
						}) as unknown as IDataObject;

						const form = await rewuuApiRequest.call(
							this,
							'POST',
							'/forms',
							body,
							undefined,
							requestId === '' ? undefined : { 'Idempotency-Key': requestId },
						);
						returnData.push({ json: form, pairedItem: { item: itemIndex } });
						continue;
					}

					if (operation === 'get') {
						const formId = String(this.getNodeParameter('formId', itemIndex));
						const form = await rewuuApiRequest.call(this, 'GET', `/forms/${formId}`);
						returnData.push({ json: form, pairedItem: { item: itemIndex } });
						continue;
					}

					if (operation === 'getAll') {
						const forms = await readPages(this, '/forms', {}, itemIndex);
						returnData.push(
							...forms.map((json) => ({ json, pairedItem: { item: itemIndex } })),
						);
						continue;
					}

					if (operation === 'getOptions') {
						const options = await rewuuApiRequest.call(this, 'GET', '/forms/options');
						returnData.push({ json: options, pairedItem: { item: itemIndex } });
						continue;
					}
				}

				if (resource === 'conversation') {
					if (operation === 'get') {
						const conversationId = String(this.getNodeParameter('conversationId', itemIndex));
						const conversation = await rewuuApiRequest.call(
							this,
							'GET',
							`/conversations/${conversationId}`,
						);
						returnData.push({ json: conversation, pairedItem: { item: itemIndex } });
						continue;
					}

					if (operation === 'getAll') {
						const filters = this.getNodeParameter('filters', itemIndex, {}) as IDataObject;
						const query = buildListQuery({
							formId: filters.formId,
							since: filters.since,
						}) as IDataObject;
						const conversations = await readPages(this, '/conversations', query, itemIndex);
						returnData.push(
							...conversations.map((json) => ({ json, pairedItem: { item: itemIndex } })),
						);
						continue;
					}
				}

				if (resource === 'withdrawal' && operation === 'getAll') {
					const filters = this.getNodeParameter('filters', itemIndex, {}) as IDataObject;
					const query = buildListQuery({ formId: filters.formId }) as IDataObject;
					const withdrawals = await readPages(this, '/withdrawals', query, itemIndex);
					returnData.push(
						...withdrawals.map((json) => ({ json, pairedItem: { item: itemIndex } })),
					);
					continue;
				}

				throw new NodeOperationError(
					this.getNode(),
					`The operation "${operation}" is not available for the resource "${resource}".`,
					{ itemIndex },
				);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				// An operation error is already n8n's own; anything else is wrapped so the UI keeps its context.
				const failure =
					error instanceof NodeOperationError
						? error
						: new NodeOperationError(this.getNode(), error as Error, { itemIndex });
				throw failure;
			}
		}

		return [returnData];
	}

}
