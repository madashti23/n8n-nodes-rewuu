import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Standard Webhooks verification for Rewuu's webhook events.
 *
 * Rewuu signs each delivery the way the Standard Webhooks specification describes: an HMAC-SHA256 of
 * `id.timestamp.body`, base64 encoded, sent as `webhook-signature: v1,<signature>` beside
 * `webhook-id` and `webhook-timestamp`. The endpoint's secret starts with `whsec_` and the rest is the
 * base64 encoding of the key's bytes. An endpoint may sign with more than one secret for a day after a
 * rotation, so the header can hold several space separated signatures.
 *
 * This module holds no n8n imports, so it can be unit tested on its own.
 */

const SETTINGS = 'https://rewuu.com/dashboard/settings?section=integrations';

/** How far a delivery's timestamp may be from now, in seconds, unless the workflow says otherwise. */
export const DEFAULT_TOLERANCE_SECONDS = 300;

export const SIGNATURE_VERSION = 'v1';

export interface RewuuWebhookHeaders {
	'webhook-id'?: string;
	'webhook-timestamp'?: string;
	'webhook-signature'?: string;
}

export type SignatureFailure =
	| 'missing_secret'
	| 'missing_headers'
	| 'invalid_timestamp'
	| 'stale_timestamp'
	| 'invalid_signature';

export interface SignatureCheck {
	valid: boolean;
	reason?: SignatureFailure;
	/** A sentence for the workflow's error, naming what to do about it. */
	message?: string;
}

export interface VerifySignatureInput {
	/** The endpoint's `whsec_...` secret, as Rewuu returned it when the webhook was made. */
	secret: string;
	headers: RewuuWebhookHeaders;
	/** The request body exactly as sent, as text. */
	body: string;
	toleranceSeconds?: number;
	/** Seconds since the epoch; taken from the clock when omitted. */
	nowSeconds?: number;
}

/** The header names Rewuu sends, lowercased, with any repeated values joined by a space. */
export function normalizeHeaders(raw: Record<string, unknown>): RewuuWebhookHeaders {
	const headers: RewuuWebhookHeaders = {};
	for (const [name, value] of Object.entries(raw)) {
		const key = name.toLowerCase();
		if (key !== 'webhook-id' && key !== 'webhook-timestamp' && key !== 'webhook-signature') continue;
		const text = Array.isArray(value) ? value.join(' ') : value == null ? '' : String(value);
		headers[key] = text;
	}
	return headers;
}

/** The HMAC key: the secret without its `whsec_` prefix, base64 decoded. */
export function signingKey(secret: string): Buffer {
	return Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');
}

/** The base64 HMAC-SHA256 of `id.timestamp.body` under `secret`. */
export function expectedSignature(secret: string, id: string, timestamp: string, body: string): Buffer {
	return createHmac('sha256', signingKey(secret)).update(`${id}.${timestamp}.${body}`, 'utf8').digest();
}

/** Every `v1` signature the header carries, as bytes. Other versions are ignored, as the specification asks. */
export function signaturesOf(header: string): Buffer[] {
	const found: Buffer[] = [];
	for (const part of String(header).trim().split(/\s+/)) {
		if (!part) continue;
		const comma = part.indexOf(',');
		if (comma === -1) continue;
		if (part.slice(0, comma) !== SIGNATURE_VERSION) continue;
		const value = part.slice(comma + 1).trim();
		if (!value) continue;
		found.push(Buffer.from(value, 'base64'));
	}
	return found;
}

/**
 * Checks one delivery against the endpoint's secret.
 *
 * A missing secret or header is reported before anything is compared, a timestamp that is not a whole
 * number of seconds is refused, and one further from now than the tolerance is refused as stale: a
 * signature that is right but a day old is a replay. The comparison itself is constant time.
 */
export function verifySignature(input: VerifySignatureInput): SignatureCheck {
	const { secret, headers, body } = input;
	const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
	const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);

	if (!secret) {
		return {
			valid: false,
			reason: 'missing_secret',
			message: `This workflow does not have the webhook's secret. Turn the trigger off and on again so Rewuu issues a new one, then check the endpoint in ${SETTINGS}.`,
		};
	}

	const id = headers['webhook-id'];
	const timestamp = headers['webhook-timestamp'];
	const signature = headers['webhook-signature'];

	if (!id || !timestamp || !signature) {
		return {
			valid: false,
			reason: 'missing_headers',
			message:
				'This request is not a Rewuu event: it has no webhook-id, webhook-timestamp and webhook-signature headers.',
		};
	}

	if (!/^\d+$/.test(timestamp)) {
		return {
			valid: false,
			reason: 'invalid_timestamp',
			message: 'The webhook-timestamp header is not a whole number of seconds.',
		};
	}

	const sentAt = Number(timestamp);
	if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > tolerance) {
		return {
			valid: false,
			reason: 'stale_timestamp',
			message: `This event was sent more than ${tolerance} seconds away from this workflow's clock, so it was not taken. Check the clocks, or raise the signature tolerance.`,
		};
	}

	if (typeof body !== 'string') {
		return {
			valid: false,
			reason: 'invalid_signature',
			message: 'The request body could not be read as text, so its signature could not be checked.',
		};
	}

	const expected = expectedSignature(secret, id, timestamp, body);
	const matches = signaturesOf(signature).some(
		(given) => given.length === expected.length && timingSafeEqual(given, expected),
	);

	if (!matches) {
		return {
			valid: false,
			reason: 'invalid_signature',
			message: `This event is not signed with this workflow's secret. If the endpoint's secret was changed in Rewuu, turn the trigger off and on again. Endpoints: ${SETTINGS}`,
		};
	}

	return { valid: true };
}
