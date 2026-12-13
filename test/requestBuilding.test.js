'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
	buildCreateFormBody,
	buildWebhookBody,
	buildListQuery,
	normalizeBaseUrl,
	isUuid,
	rawBodyText,
	toBoolean,
	toInteger,
} = require('../dist/nodes/Rewuu/builders.js');

const { rewuuApiRequest, rewuuApiRequestAllItems } = require('../dist/nodes/Rewuu/GenericFunctions.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('a form body carries only what was chosen', () => {
	const body = buildCreateFormBody({
		name: '  Café visits  ',
		purpose: ' How guests found their visit ',
		openingQuestionLanguage: '',
		tone: 'warm',
	});
	assert.deepEqual(body, {
		name: 'Café visits',
		purpose: 'How guests found their visit',
		tone: 'warm',
	});
});

test('a form body repeats Rewuu’s own field names, never the node’s', () => {
	const body = buildCreateFormBody({
		name: 'Visits',
		purpose: 'Why guests came',
		offerName: 'true',
		nameFormat: 'first_last',
		offerEmail: false,
		phoneCountryCodeRequired: 'false',
		customFieldNames: 'Order number, Table',
		responseLimit: '25',
		validFrom: '2026-12-01T09:00:00.000Z',
		validUntil: '2026-12-31T17:00:00.000Z',
		ruleSetIds: ['b', 'a'],
		excludedRuleSetIds: ['c'],
	});

	assert.deepEqual(body.customer_disclosure, {
		offer_name: true,
		name_format: 'first_last',
		offer_email: false,
		phone_country_code_required: false,
		custom_fields: [{ label: 'Order number' }, { label: 'Table' }],
	});
	assert.deepEqual(body.validity, {
		mode: 'scheduled',
		valid_from: '2026-12-01T09:00:00.000Z',
		valid_until: '2026-12-31T17:00:00.000Z',
	});
	assert.equal(body.response_limit, 25);
	assert.deepEqual(body.rules, { set_ids: ['a', 'b'], excluded_set_ids: ['c'] });
});

test('a form with one date is not sent as scheduled, and no rule sets means no rules', () => {
	const body = buildCreateFormBody({
		name: 'Visits',
		purpose: 'Why guests came',
		validFrom: '2026-12-01T09:00:00.000Z',
		validUntil: '',
		ruleSetIds: [],
		excludedRuleSetIds: [],
	});
	assert.equal(body.validity, undefined);
	assert.equal(body.rules, undefined);
});

test('a form with no choices sends only its name and purpose', () => {
	const body = buildCreateFormBody({ name: 'Visits', purpose: 'Why guests came' });
	assert.deepEqual(Object.keys(body).sort(), ['name', 'purpose']);
});

test('the same rule sets in another order are the same request', () => {
	const one = buildCreateFormBody({ name: 'A', purpose: 'B', ruleSetIds: ['x', 'y', 'z'] });
	const two = buildCreateFormBody({ name: 'A', purpose: 'B', ruleSetIds: ['z', 'x', 'y'] });
	assert.equal(JSON.stringify(one), JSON.stringify(two));
});

test('a webhook body names its form only when a form was chosen', () => {
	const formId = '2b9e7c1f-4d5a-4e8b-a3c6-7f0d1e2b9a58';
	assert.deepEqual(buildWebhookBody({ url: 'https://n8n.example.com/webhook/a', events: ['rule.fired'], formId }), {
		url: 'https://n8n.example.com/webhook/a',
		events: ['rule.fired'],
		form_id: formId,
	});
	assert.equal(buildWebhookBody({ url: 'https://x.test/h', events: ['rule.fired'], formId: '' }).form_id, null);
	assert.equal(buildWebhookBody({ url: 'https://x.test/h', events: ['rule.fired'], formId: 'nope' }).form_id, null);
});

test('a request id is recognised as a UUID, and anything else is not', () => {
	const id = '3f1b7c2e-6a4d-4c1f-9b2e-5d8a7c6b4e10';
	assert.equal(isUuid(id), true);
	assert.equal(isUuid(id.toUpperCase()), true);
	assert.equal(isUuid('not-a-uuid'), false);
	assert.equal(isUuid(undefined), false);
});

test('a list query leaves out what was not asked for', () => {
	const formId = '2b9e7c1f-4d5a-4e8b-a3c6-7f0d1e2b9a58';
	assert.deepEqual(
		buildListQuery({ formId, since: '2026-11-01T00:00:00.000Z', limit: '25' }),
		{ form_id: formId, since: '2026-11-01T00:00:00.000Z', limit: 25 },
	);
	assert.deepEqual(buildListQuery({ formId: '', since: '', limit: 0 }), {});
	assert.deepEqual(buildListQuery({ formId: 'not-a-uuid' }), {});
});

test('the base URL keeps its path and loses a trailing slash', () => {
	assert.equal(normalizeBaseUrl('https://rewuu.com/api/rest/v1/'), 'https://rewuu.com/api/rest/v1');
	assert.equal(normalizeBaseUrl('  '), 'https://rewuu.com/api/rest/v1');
	assert.equal(normalizeBaseUrl(undefined), 'https://rewuu.com/api/rest/v1');
});

test('the text a signature is checked against is the body as sent', () => {
	const raw = Buffer.from('{"a":1}', 'utf8');
	assert.equal(rawBodyText({ rawBody: raw }), '{"a":1}');
	assert.equal(rawBodyText({ rawBody: '{"a":1}' }), '{"a":1}');
	assert.equal(rawBodyText({ parsedBody: { a: 1 } }), '{"a":1}');
	assert.equal(rawBodyText({}), undefined);
});

test('mapped text values become the types Rewuu checks', () => {
	assert.equal(toBoolean('true'), true);
	assert.equal(toBoolean('false'), false);
	assert.equal(toBoolean('yes'), undefined);
	assert.equal(toInteger('12'), 12);
	assert.equal(toInteger('1.5'), undefined);
	assert.equal(toInteger(7), 7);
});

/** A stand-in for n8n's execution context, recording every request it is given. */
function fakeContext(pages) {
	const calls = [];
	const context = {
		getCredentials: async () => ({
			apiKey: 'rwu_test_key',
			baseUrl: 'https://rewuu.com/api/rest/v1/',
		}),
		getNode: () => ({
			id: '1',
			name: 'Rewuu',
			type: 'n8n-nodes-rewuu.rewuu',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		helpers: {
			httpRequestWithAuthentication: async (credentialType, options) => {
				calls.push({ credentialType, options });
				return pages.shift() ?? { data: [], next_cursor: null };
			},
		},
	};
	return { context, calls };
}

test('a request is made against the base URL, with the bearer credential and JSON', async () => {
	const { context, calls } = fakeContext([{ business: { id: 'b1', name: 'Corner Bean' }, scopes: [] }]);
	const result = await rewuuApiRequest.call(context, 'GET', '/me');

	assert.equal(calls.length, 1);
	assert.equal(calls[0].credentialType, 'rewuuApi');
	assert.equal(calls[0].options.url, 'https://rewuu.com/api/rest/v1/me');
	assert.equal(calls[0].options.method, 'GET');
	assert.equal(calls[0].options.json, true);
	assert.equal(calls[0].options.body, undefined);
	assert.equal(result.business.id, 'b1');
});

test('a POST sends its body, its headers and no empty query', async () => {
	const { context, calls } = fakeContext([{ id: 'w1', secret: 'whsec_x' }]);
	await rewuuApiRequest.call(
		context,
		'POST',
		'/webhooks',
		{ url: 'https://x.test/h', events: ['rule.fired'], form_id: null },
		{},
		{ 'Idempotency-Key': 'abc' },
	);

	const options = calls[0].options;
	assert.equal(options.qs, undefined);
	assert.deepEqual(options.body, { url: 'https://x.test/h', events: ['rule.fired'], form_id: null });
	assert.equal(options.headers['Idempotency-Key'], 'abc');
});

test('a list is read a page at a time until its cursor runs out', async () => {
	const { context, calls } = fakeContext([
		{ data: [{ id: '1' }, { id: '2' }], next_cursor: 'page2' },
		{ data: [{ id: '3' }], next_cursor: null },
	]);

	const items = await rewuuApiRequestAllItems.call(context, '/conversations', { form_id: 'f1' }, true, 0, 50);

	assert.deepEqual(items.map((item) => item.id), ['1', '2', '3']);
	assert.equal(calls.length, 2);
	assert.equal(calls[0].options.qs.limit, 50);
	assert.equal(calls[0].options.qs.cursor, undefined);
	assert.equal(calls[0].options.qs.form_id, 'f1');
	assert.equal(calls[1].options.qs.cursor, 'page2');
});

test('a limit stops the pages at that many items', async () => {
	const { context, calls } = fakeContext([
		{ data: [{ id: '1' }, { id: '2' }], next_cursor: 'more' },
		{ data: [{ id: '3' }, { id: '4' }], next_cursor: null },
	]);

	const items = await rewuuApiRequestAllItems.call(context, '/forms', {}, false, 3, 100);

	assert.deepEqual(items.map((item) => item.id), ['1', '2', '3']);
	assert.equal(calls.length, 2);
	assert.equal(calls[0].options.qs.limit, 3);
	assert.equal(calls[1].options.qs.limit, 1);
});

test('an empty page ends the reading, whatever the cursor says', async () => {
	const { context, calls } = fakeContext([{ data: [], next_cursor: 'still-more' }]);
	const items = await rewuuApiRequestAllItems.call(context, '/withdrawals', {}, true, 0, 50);
	assert.deepEqual(items, []);
	assert.equal(calls.length, 1);
});

test('a cursor that never moves ends the reading instead of looping', async () => {
	const { context, calls } = fakeContext([
		{ data: [{ id: '1' }, { id: '2' }], next_cursor: 'same' },
		{ data: [{ id: '3' }], next_cursor: 'same' },
	]);
	const items = await rewuuApiRequestAllItems.call(context, '/forms', {}, true, 0, 100);
	assert.deepEqual(items.map((item) => item.id), ['1', '2', '3']);
	assert.equal(calls.length, 2);
});
