import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { normalizeBaseUrl } from './builders';

export type RewuuContext =
	| IExecuteFunctions
	| IHookFunctions
	| ILoadOptionsFunctions
	| IWebhookFunctions;

const CREDENTIAL_TYPE = 'rewuuApi';

async function baseUrlOf(context: RewuuContext): Promise<string> {
	const credentials = await context.getCredentials(CREDENTIAL_TYPE);
	return normalizeBaseUrl(credentials.baseUrl);
}

/**
 * One call to Rewuu's REST API.
 *
 * Every call carries the API key's bearer token, which also decides the business. Rewuu answers a
 * refusal in one shape, `{ error: { code, message } }`; that message is what the workflow shows, with
 * the code and the status beside it, so a refused key or a missing scope reads as itself.
 */
export async function rewuuApiRequest(
	this: RewuuContext,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: IDataObject,
	query?: IDataObject,
	headers?: IDataObject,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${await baseUrlOf(this)}${endpoint}`,
		json: true,
		headers: {
			Accept: 'application/json',
			...(headers ?? {}),
		},
	};

	if (query && Object.keys(query).length > 0) options.qs = query;
	if (body !== undefined) options.body = body;

	try {
		const response = (await this.helpers.httpRequestWithAuthentication.call(
			this,
			CREDENTIAL_TYPE,
			options,
		)) as IDataObject | string;
		return typeof response === 'string' || response === undefined ? {} : response;
	} catch (error) {
		throw apiError(this, error, method, endpoint);
	}
}

/** Rewuu's own words for a refusal, kept as they are, with its code and status for the workflow to branch on. */
function apiError(
	context: RewuuContext,
	error: unknown,
	method: string,
	endpoint: string,
): NodeApiError | NodeOperationError {
	const node = context.getNode();
	const failure = error as {
		httpCode?: string | number;
		statusCode?: number;
		response?: { status?: number; body?: unknown; data?: unknown };
		message?: string;
	};

	const status = failure.httpCode ?? failure.statusCode ?? failure.response?.status;
	const payload = (failure.response?.body ?? failure.response?.data) as
		| { error?: { code?: string; message?: string } }
		| undefined;
	const rewuuMessage = payload?.error?.message;
	const code = payload?.error?.code;

	if (rewuuMessage) {
		const description = code
			? `Rewuu answered ${code}${status ? ` (HTTP ${status})` : ''}.`
			: `Rewuu refused ${method} ${endpoint}.`;
		return new NodeApiError(
			node,
			error as JsonObject,
			{
				message: rewuuMessage,
				description,
				httpCode: status ? String(status) : undefined,
			},
		);
	}

	if (status === 401) {
		return new NodeApiError(node, error as JsonObject, {
			message: 'Rewuu did not accept the API key.',
			description:
				'Check the key in the Rewuu credential, or make a new one under Settings -> Integrations -> API keys.',
			httpCode: '401',
		});
	}

	if (status === 403) {
		return new NodeApiError(node, error as JsonObject, {
			message: 'This API key cannot do that.',
			description:
				'The key is read-only. A full-access key is needed to make forms and manage webhooks.',
			httpCode: '403',
		});
	}

	return new NodeApiError(node, error as JsonObject, {
		message: failure.message ?? `The call to Rewuu failed: ${method} ${endpoint}.`,
	});
}

/** Whether a refusal means the thing being deleted is already gone. */
export function isNotFound(error: unknown): boolean {
	const failure = error as {
		httpCode?: string | number;
		statusCode?: number;
		response?: { status?: number; body?: { error?: { code?: string } } };
	};
	const status = failure.httpCode ?? failure.statusCode ?? failure.response?.status;
	return status === 404 || status === '404' || failure.response?.body?.error?.code === 'not_found';
}

/**
 * Every page of a list endpoint, following `next_cursor` until it runs out.
 *
 * `returnAll` reads to the end, a page at a time; otherwise the pages stop at `limit` items. Rewuu caps
 * a page (100 forms, 50 conversations and withdrawals), so the page size is capped to match.
 */
export async function rewuuApiRequestAllItems(
	this: RewuuContext,
	endpoint: string,
	query: IDataObject,
	returnAll: boolean,
	limit: number,
	maxPageSize: number,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;

	for (;;) {
		const cursorBefore = cursor;
		const pageSize = returnAll ? maxPageSize : Math.min(limit - items.length, maxPageSize);
		if (pageSize < 1) break;

		const response = await rewuuApiRequest.call(this, 'GET', endpoint, undefined, {
			...query,
			limit: pageSize,
			...(cursor ? { cursor } : {}),
		});

		const page = Array.isArray(response.data) ? (response.data as IDataObject[]) : [];
		items.push(...page);

		cursor = typeof response.next_cursor === 'string' ? response.next_cursor : undefined;
		// A page that hands back the cursor it was given would be read for ever; it ends the reading.
		if (page.length === 0 || !cursor || cursor === cursorBefore) break;
		if (!returnAll && items.length >= limit) break;
	}

	return returnAll ? items : items.slice(0, limit);
}
