'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');

const {
	verifySignature,
	signingKey,
	expectedSignature,
	signaturesOf,
	normalizeHeaders,
	DEFAULT_TOLERANCE_SECONDS,
} = require('../dist/nodes/Rewuu/webhookSignature.js');

const SECRET = `whsec_${randomBytes(24).toString('base64')}`;
const BODY = JSON.stringify({
	id: '77590774-cf91-483b-ab4a-5c6968cc60cc',
	type: 'conversation.finished',
	created_at: '2026-11-21T09:42:17.000Z',
	data: { conversation: { id: '6f1d2c4a-8b3e-4f7a-9c21-5d0e8a7b3f14' } },
});

function signedHeaders({ secret = SECRET, id = 'msg_2b7f', timestamp = '1763718137', body = BODY } = {}) {
	const signature = createHmac('sha256', signingKey(secret))
		.update(`${id}.${timestamp}.${body}`, 'utf8')
		.digest('base64');
	return {
		'webhook-id': id,
		'webhook-timestamp': timestamp,
		'webhook-signature': `v1,${signature}`,
	};
}

test('the signing key is the secret without its prefix, base64 decoded', () => {
	const raw = randomBytes(32);
	assert.deepEqual(signingKey(`whsec_${raw.toString('base64')}`), raw);
	assert.deepEqual(signingKey(raw.toString('base64')), raw);
	assert.equal(
		expectedSignature(SECRET, 'id', '1', BODY).toString('base64'),
		createHmac('sha256', signingKey(SECRET)).update(`id.1.${BODY}`).digest('base64'),
	);
});

test('an event signed with the endpoint secret is taken', () => {
	const check = verifySignature({
		secret: SECRET,
		headers: signedHeaders(),
		body: BODY,
		nowSeconds: 1763718137,
	});
	assert.equal(check.valid, true);
	assert.equal(check.reason, undefined);
});

test('the clock may differ from the sender by the tolerance, and no more', () => {
	const headers = signedHeaders({ timestamp: '1763718137' });

	assert.equal(
		verifySignature({
			secret: SECRET,
			headers,
			body: BODY,
			nowSeconds: 1763718137 + DEFAULT_TOLERANCE_SECONDS,
		}).valid,
		true,
	);

	const late = verifySignature({
		secret: SECRET,
		headers,
		body: BODY,
		nowSeconds: 1763718137 + DEFAULT_TOLERANCE_SECONDS + 1,
	});
	assert.equal(late.valid, false);
	assert.equal(late.reason, 'stale_timestamp');
	assert.match(late.message, /tolerance/);
});

test('a signature under another secret is refused', () => {
	const check = verifySignature({
		secret: `whsec_${randomBytes(24).toString('base64')}`,
		headers: signedHeaders(),
		body: BODY,
		nowSeconds: 1763718137,
	});
	assert.equal(check.valid, false);
	assert.equal(check.reason, 'invalid_signature');
	assert.match(check.message, /not signed with this/);
});

test('a body changed after signing is refused', () => {
	const check = verifySignature({
		secret: SECRET,
		headers: signedHeaders(),
		body: BODY.replace('conversation.finished', 'conversation.updated'),
		nowSeconds: 1763718137,
	});
	assert.equal(check.valid, false);
	assert.equal(check.reason, 'invalid_signature');
});

test('any v1 signature in the header is enough, so a rotated secret still verifies', () => {
	const oldSecret = `whsec_${randomBytes(24).toString('base64')}`;
	const oldHeader = signedHeaders({ secret: oldSecret })['webhook-signature'];
	const current = signedHeaders()['webhook-signature'];

	const headers = { ...signedHeaders(), 'webhook-signature': `${oldHeader} ${current}` };
	assert.equal(
		verifySignature({ secret: SECRET, headers, body: BODY, nowSeconds: 1763718137 }).valid,
		true,
	);

	// A version this receiver does not know is ignored, never accepted.
	const unknownVersion = { ...signedHeaders(), 'webhook-signature': `v2,${current.slice(3)}` };
	assert.equal(
		verifySignature({ secret: SECRET, headers: unknownVersion, body: BODY, nowSeconds: 1763718137 })
			.reason,
		'invalid_signature',
	);
});

test('missing headers are reported as such, before anything is compared', () => {
	const check = verifySignature({ secret: SECRET, headers: {}, body: BODY });
	assert.equal(check.valid, false);
	assert.equal(check.reason, 'missing_headers');
});

test('a missing secret says how to get one again', () => {
	const check = verifySignature({ secret: '', headers: signedHeaders(), body: BODY });
	assert.equal(check.reason, 'missing_secret');
	assert.match(check.message, /Turn the trigger off and on again/);
});

test('a timestamp that is not whole seconds is refused', () => {
	const headers = { ...signedHeaders(), 'webhook-timestamp': '17.5' };
	assert.equal(verifySignature({ secret: SECRET, headers, body: BODY }).reason, 'invalid_timestamp');
});

test('a signature of another length is refused without throwing', () => {
	const headers = { ...signedHeaders(), 'webhook-signature': 'v1,short' };
	assert.equal(
		verifySignature({ secret: SECRET, headers, body: BODY, nowSeconds: 1763718137 }).reason,
		'invalid_signature',
	);
});

test('signaturesOf reads every v1 entry and ignores the rest', () => {
	const list = signaturesOf('v1,AAA v2,BBB v1,CCC');
	assert.equal(list.length, 2);
	assert.equal(list[0].toString('base64'), 'AAA=');
});

test('headers are found whatever case they arrive in, arrays joined by a space', () => {
	const headers = normalizeHeaders({
		'Webhook-Id': 'id_1',
		'WEBHOOK-TIMESTAMP': '1763718137',
		'webhook-signature': ['v1,AAA', 'v1,BBB'],
		'content-type': 'application/json',
	});
	assert.deepEqual(headers, {
		'webhook-id': 'id_1',
		'webhook-timestamp': '1763718137',
		'webhook-signature': 'v1,AAA v1,BBB',
	});
});
