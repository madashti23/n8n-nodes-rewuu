import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { randomUUID } from 'node:crypto';

import { buildWebhookBody, rawBodyText } from './builders';
import { isNotFound, rewuuApiRequest } from './GenericFunctions';
import { getForms } from './loadOptions';
import {
	DEFAULT_TOLERANCE_SECONDS,
	normalizeHeaders,
	verifySignature,
} from './webhookSignature';

/** The events Rewuu sends, as the workflow may choose them. */
const EVENTS = [
	{
		name: 'Conversation Finished',
		value: 'conversation.finished',
		description:
			'A conversation reached the business: it was finished, or it was left unfinished and given to the business two hours later',
	},
	{
		name: 'Conversation Updated',
		value: 'conversation.updated',
		description: 'A customer edited an answer after the end, with the conversation as it is now',
	},
	{
		name: 'Conversation Withdrawn',
		value: 'conversation.withdrawn',
		description:
			'A customer withdrew a conversation. Its ID, product, form and time are sent, never what they wrote.',
	},
	{
		name: 'Rule Carried Out',
		value: 'rule.fired',
		description:
			'One of the business’s own rules was carried out in a conversation that reached the business',
	},
];

const SETTINGS_URL = 'https://rewuu.com/dashboard/settings?section=integrations';

/**
 * Deletes an endpoint, treating one that is already gone as deleted, and forgets the secret the
 * workflow kept for it. Kept outside the node class because n8n calls the webhook methods with the
 * hook context as `this`, not the node.
 */
async function removeEndpoint(context: IHookFunctions, endpointId: string): Promise<void> {
	try {
		await rewuuApiRequest.call(context, 'DELETE', `/webhooks/${endpointId}`);
	} catch (error) {
		// A refusal has already become a NodeApiError in rewuuApiRequest; one that says the endpoint is
		// gone is the outcome this asked for.
		const failure = error as Error;
		if (!isNotFound(failure)) throw failure;
	}
	const staticData = context.getWorkflowStaticData('node');
	delete staticData.endpointId;
	delete staticData.secret;
	delete staticData.url;
	delete staticData.pendingIdempotencyKey;
}

export class RewuuTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Rewuu Trigger',
		name: 'rewuuTrigger',
		icon: { light: 'file:rewuu.svg', dark: 'file:rewuu.dark.svg' },
		group: ['trigger'],
		version: [1],
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts a workflow when Rewuu sends an event about a conversation',
		defaults: { name: 'Rewuu Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'rewuuApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['conversation.finished'],
				options: EVENTS,
				description: 'The events that start this workflow',
			},
			{
				displayName: 'Form Name or ID',
				name: 'formId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getForms' },
				default: '',
				description: 'Only this form’s events. Leave empty for every form. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Verify Signature',
				name: 'verifySignature',
				type: 'boolean',
				default: true,
				description:
					'Whether to check each event’s Standard Webhooks signature with the endpoint’s secret, and refuse one that does not match. Keep this on outside testing.',
			},
			{
				displayName: 'Signature Tolerance (Seconds)',
				name: 'toleranceSeconds',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: DEFAULT_TOLERANCE_SECONDS,
				displayOptions: { show: { verifySignature: [true] } },
				description:
					'How far an event’s timestamp may be from this n8n instance’s clock. An event further away is refused as a replay.',
			},
		],
	};

	methods = {
		loadOptions: { getForms },
	};

	webhookMethods = {
		default: {
			/**
			 * Whether this workflow still has its endpoint in Rewuu.
			 *
			 * The secret is only returned when an endpoint is made, so a workflow that has lost it (a new
			 * workflow, a cleared static data store) cannot check signatures for that endpoint: it removes
			 * it and makes another, which is what keeps a stale endpoint from holding one of the business's
			 * ten places.
			 */
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const endpointId = staticData.endpointId as string | undefined;
				if (!endpointId) return false;

				const response = await rewuuApiRequest.call(this, 'GET', '/webhooks');
				const endpoints = Array.isArray(response.data) ? (response.data as IDataObject[]) : [];
				const found = endpoints.find((endpoint) => endpoint.id === endpointId);

				if (!found) {
					delete staticData.endpointId;
					delete staticData.secret;
					return false;
				}

				const webhookUrl = this.getNodeWebhookUrl('default') ?? '';
				const endpointUrl = typeof found.url === 'string' ? found.url : '';
				const movedUrl = endpointUrl !== '' && webhookUrl !== '' && !webhookUrl.startsWith(endpointUrl);
				const switchedOff = found.state !== 'active';
				const noSecret = !staticData.secret;

				// The workflow's own choices may have changed since the endpoint was made. Comparing them with
				// the endpoint Rewuu holds keeps the two the same: an endpoint that sends other events, or
				// another form's, is removed and made again rather than left quietly out of date.
				const wanted = [...(this.getNodeParameter('events', []) as string[])].sort().join(',');
				const held = Array.isArray(found.events) ? [...(found.events as string[])].sort().join(',') : '';
				const eventsChanged = wanted !== held;

				const formId = this.getNodeParameter('formId', '') as string;
				const heldForm = found.form && typeof found.form === 'object'
					? ((found.form as IDataObject).id as string | undefined) ?? null
					: null;
				const formChanged = (formId === '' ? null : formId) !== heldForm;

				if (switchedOff || movedUrl || noSecret || eventsChanged || formChanged) {
					await removeEndpoint(this, endpointId);
					return false;
				}

				return true;
			},

			/** Adds an endpoint for this workflow's address, and keeps the secret Rewuu returns with it. */
			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				if (!webhookUrl) {
					throw new NodeOperationError(
						this.getNode(),
						'This workflow has no webhook address yet. Save the workflow, then turn the trigger on again.',
					);
				}

				const staticData = this.getWorkflowStaticData('node');
				const events = this.getNodeParameter('events', []) as string[];
				const formId = this.getNodeParameter('formId', '') as string;

				const body = buildWebhookBody({ url: webhookUrl, events, formId }) as unknown as IDataObject;

				// One key for this activation, kept before the call: an activation retried after a lost reply
				// asks for the endpoint it already made, with its secret, instead of a second one. It is
				// dropped once the endpoint is made or removed, so turning the trigger off and on again asks
				// for a new endpoint rather than the removed one.
				const idempotencyKey =
					(staticData.pendingIdempotencyKey as string | undefined) ?? randomUUID();
				staticData.pendingIdempotencyKey = idempotencyKey;

				const created = await rewuuApiRequest.call(
					this,
					'POST',
					'/webhooks',
					body,
					undefined,
					{ 'Idempotency-Key': idempotencyKey },
				);

				staticData.endpointId = created.id;
				staticData.secret = created.secret;
				staticData.url = webhookUrl;
				delete staticData.pendingIdempotencyKey;

				return true;
			},

			/** Removes this workflow's endpoint. One that is already gone is done. */
			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const endpointId = staticData.endpointId as string | undefined;

				if (endpointId) await removeEndpoint(this, endpointId);

				delete staticData.endpointId;
				delete staticData.secret;
				delete staticData.url;

				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const body = this.getBodyData();
		const verify = this.getNodeParameter('verifySignature', true) as boolean;

		if (verify) {
			const staticData = this.getWorkflowStaticData('node');
			const secret = (staticData.secret as string | undefined) ?? '';
			const toleranceSeconds = this.getNodeParameter(
				'toleranceSeconds',
				DEFAULT_TOLERANCE_SECONDS,
			) as number;

			const request = this.getRequestObject() as unknown as {
				headers?: Record<string, unknown>;
				rawBody?: Buffer | string;
				body?: unknown;
			};

			const text = rawBodyText({
				rawBody: request.rawBody,
				body: request.body,
				parsedBody: body,
			});

			const check = verifySignature({
				secret,
				headers: normalizeHeaders(request.headers ?? {}),
				body: text ?? '',
				toleranceSeconds,
			});

			if (!check.valid) {
				throw new NodeOperationError(
					this.getNode(),
					check.message ?? 'This event could not be verified.',
					{
						description: `Reason: ${check.reason ?? 'unknown'}. The endpoint is in Rewuu under ${SETTINGS_URL}.`,
					},
				);
			}
		}

		return {
			workflowData: [[{ json: body as IDataObject }]],
		};
	}
}
