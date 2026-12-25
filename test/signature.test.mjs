import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import signature from '../dist/nodes/AceitunoTrigger/signature.js';

const { isSignedByAceituno } = signature;

const key = Buffer.from('local-test-key-of-thirty-two-byt');
const secret = `whsec_${key.toString('base64')}`;
const now = 1_800_000_000;
const body = Buffer.from('{\n  "type": "customer.created"\n}');

function signed(timestamp = now, content = body) {
	const hmac = createHmac('sha256', key).update(`w1.${timestamp}.`).update(content);
	return {
		'webhook-id': 'w1',
		'webhook-timestamp': String(timestamp),
		'webhook-signature': `v1,${hmac.digest('base64')}`,
	};
}

describe("checking Aceituno's signature", () => {
	it('accepts the body exactly as it was sent', () => {
		assert.equal(isSignedByAceituno(body, signed(), secret, now), true);
	});

	it('accepts one matching signature among several', () => {
		const headers = signed();
		headers['webhook-signature'] = `v1,AAAA ${headers['webhook-signature']}`;
		assert.equal(isSignedByAceituno(body, headers, secret, now), true);
	});

	it('refuses a changed body, a stale timestamp and missing headers', () => {
		assert.equal(isSignedByAceituno(Buffer.from('{}'), signed(), secret, now), false);
		assert.equal(isSignedByAceituno(body, signed(now - 301), secret, now), false);
		assert.equal(isSignedByAceituno(body, {}, secret, now), false);
	});
});
