/**
 * The parts of Rewuu's REST API that are easier to check when they are built away from n8n: the bodies of
 * POST /forms and POST /webhooks, the request id that makes a retry the same request, and the text a
 * signature is checked against. No n8n imports, so these can be unit tested on their own.
 */

export const DEFAULT_BASE_URL = 'https://rewuu.com/api/rest/v1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
	return typeof value === 'string' && UUID.test(value);
}

/** The API address without a trailing slash, so paths can be appended to it. */
export function normalizeBaseUrl(value: unknown): string {
	const text = typeof value === 'string' && value.trim() !== '' ? value.trim() : DEFAULT_BASE_URL;
	return text.replace(/\/+$/, '');
}

function filled(value: unknown): boolean {
	return value !== undefined && value !== null && value !== '';
}

/** Drops every field that was left empty, because Rewuu refuses a field it does not know but keeps a blank one. */
export function omitBlank<T extends Record<string, unknown>>(fields: T): Partial<T> {
	const kept: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(fields)) {
		if (filled(value)) kept[key] = value;
	}
	return kept as Partial<T>;
}

/** A mapped value from an earlier node can arrive as text, and Rewuu checks types strictly. */
export function toBoolean(value: unknown): boolean | undefined {
	if (value === true || value === 'true' || value === 1 || value === '1') return true;
	if (value === false || value === 'false' || value === 0 || value === '0') return false;
	return undefined;
}

export function toInteger(value: unknown): number | undefined {
	if (typeof value === 'number' && Number.isInteger(value)) return value;
	if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value.trim());
	return undefined;
}

function stringList(value: unknown): string[] {
	if (value === undefined || value === null || value === '') return [];
	const list = Array.isArray(value) ? value : String(value).split(',');
	return list
		.map((entry) => (typeof entry === 'string' ? entry.trim() : String(entry)))
		.filter((entry) => entry !== '');
}

export interface FormDraft {
	name: unknown;
	purpose: unknown;
	openingQuestionLanguage?: unknown;
	tone?: unknown;
	offerName?: unknown;
	nameFormat?: unknown;
	offerEmail?: unknown;
	offerPhone?: unknown;
	phoneCountryCodeRequired?: unknown;
	customFieldNames?: unknown;
	validFrom?: unknown;
	validUntil?: unknown;
	responseLimit?: unknown;
	ruleSetIds?: unknown;
	excludedRuleSetIds?: unknown;
}

export interface CreateFormBody {
	name: string;
	purpose: string;
	[key: string]: unknown;
}

/**
 * The body of POST /forms. Only what was chosen is sent: Rewuu refuses a field it does not know, and
 * applies its own defaults to what is absent. Rule set ids are sorted so that the same choice, picked in
 * another order, is still the same request.
 */
export function buildCreateFormBody(draft: FormDraft): CreateFormBody {
	const body: CreateFormBody = {
		name: typeof draft.name === 'string' ? draft.name.trim() : String(draft.name ?? '').trim(),
		purpose: typeof draft.purpose === 'string' ? draft.purpose.trim() : String(draft.purpose ?? '').trim(),
	};

	const language = typeof draft.openingQuestionLanguage === 'string' ? draft.openingQuestionLanguage : '';
	if (language !== '') body.opening_question_language = language;

	const tone = typeof draft.tone === 'string' ? draft.tone : '';
	if (tone !== '') body.tone = tone;

	const customFields = stringList(draft.customFieldNames).map((label) => ({ label }));
	const disclosure = omitBlank({
		offer_name: toBoolean(draft.offerName),
		name_format: filled(draft.nameFormat) ? draft.nameFormat : undefined,
		offer_email: toBoolean(draft.offerEmail),
		offer_phone: toBoolean(draft.offerPhone),
		phone_country_code_required: toBoolean(draft.phoneCountryCodeRequired),
		custom_fields: customFields.length > 0 ? customFields : undefined,
	});
	if (Object.keys(disclosure).length > 0) body.customer_disclosure = disclosure;

	// A scheduled form needs both dates; one alone is not sent, so Rewuu is not asked to refuse it.
	if (filled(draft.validFrom) && filled(draft.validUntil)) {
		body.validity = { mode: 'scheduled', valid_from: draft.validFrom, valid_until: draft.validUntil };
	}

	const responseLimit = toInteger(draft.responseLimit);
	if (responseLimit !== undefined) body.response_limit = responseLimit;

	const setIds = stringList(draft.ruleSetIds).sort();
	const excludedSetIds = stringList(draft.excludedRuleSetIds).sort();
	if (setIds.length > 0 || excludedSetIds.length > 0) {
		body.rules = { set_ids: setIds, excluded_set_ids: excludedSetIds };
	}

	return body;
}

export interface WebhookDraft {
	url: unknown;
	events: unknown;
	formId?: unknown;
}

export interface WebhookBody {
	url: string;
	events: string[];
	form_id: string | null;
}

export function buildWebhookBody(draft: WebhookDraft): WebhookBody {
	return {
		url: String(draft.url ?? ''),
		events: stringList(draft.events),
		form_id: isUuid(draft.formId) ? draft.formId : null,
	};
}

/** The query for a page of a list, leaving out what was not asked for. */
export function buildListQuery(input: {
	formId?: unknown;
	since?: unknown;
	limit?: unknown;
	cursor?: unknown;
}): Record<string, string | number> {
	const query: Record<string, string | number> = {};
	if (isUuid(input.formId)) query.form_id = input.formId;
	if (filled(input.since)) query.since = String(input.since);
	const limit = toInteger(input.limit);
	if (limit !== undefined && limit > 0) query.limit = limit;
	if (filled(input.cursor)) query.cursor = String(input.cursor);
	return query;
}

/**
 * The text a signature is checked against: the request body as Rewuu sent it.
 *
 * n8n's webhook request keeps the bytes it read when it can. When it does not, the parsed body is
 * written back as JSON, which is the same text for the compact JSON Rewuu sends.
 */
export function rawBodyText(request: {
	rawBody?: Buffer | string;
	body?: unknown;
	parsedBody?: unknown;
}): string | undefined {
	const raw = request.rawBody;
	if (Buffer.isBuffer(raw)) return raw.toString('utf8');
	if (typeof raw === 'string') return raw;

	const body = request.body;
	if (Buffer.isBuffer(body)) return body.toString('utf8');
	if (typeof body === 'string') return body;

	const parsed = request.parsedBody ?? body;
	if (parsed === undefined || parsed === null) return undefined;
	try {
		return JSON.stringify(parsed);
	} catch {
		return undefined;
	}
}
