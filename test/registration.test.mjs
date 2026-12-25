import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import registration from '../dist/nodes/AceitunoTrigger/registration.js';

const { isRegistered, register, unregister, signingSecrets } = registration;

const PRODUCTION = 'https://n8n.example.com/webhook/abc/webhook';
const TEST = 'https://n8n.example.com/webhook-test/abc/webhook';

function fakeApi({ allowed = 1, urls = [] } = {}) {
	let next = 0;
	const destinations = urls.map((url) => ({ id: `d${next++}`, url }));
	const request = async (method, path, body) => {
		const id = path.split('/')[5];
		if (method === 'GET') return { status: 200, body: { destinations } };
		if (method === 'POST') {
			if (destinations.length >= allowed) {
				return { status: 409, body: { error: 'conflict', reason: 'destination_limit_reached' } };
			}
			destinations.push({ id: `d${next++}`, url: body.url });
			return { status: 201, body: destinations.at(-1) };
		}
		const index = destinations.findIndex((destination) => destination.id === id);
		if (method === 'PUT') {
			destinations[index] = { ...destinations[index], url: body.url };
			return { status: 200, body: destinations[index] };
		}
		destinations.splice(index, 1);
		return { status: 204, body: '' };
	};
	return { request, urls: () => destinations.map((destination) => destination.url) };
}

describe('registering the workflow with a source', () => {
	it('adds the webhook URL as a destination', async () => {
		const api = fakeApi();
		await register(api.request, 'src', PRODUCTION);
		assert.deepEqual(api.urls(), [PRODUCTION]);
		assert.equal(await isRegistered(api.request, 'src', PRODUCTION), true);
	});

	it('changes nothing when the URL is already there', async () => {
		const api = fakeApi({ urls: [PRODUCTION] });
		await register(api.request, 'src', PRODUCTION);
		assert.deepEqual(api.urls(), [PRODUCTION]);
	});

	it('refuses to take a destination that is not this workflow', async () => {
		const api = fakeApi({ urls: ['https://app.example.com/hooks'] });
		await assert.rejects(
			register(api.request, 'src', PRODUCTION),
			/already delivers to https:\/\/app\.example\.com\/hooks/,
		);
		assert.deepEqual(api.urls(), ['https://app.example.com/hooks']);
	});

	it('refuses a URL that is not HTTPS', async () => {
		const api = fakeApi();
		await assert.rejects(
			register(api.request, 'src', 'http://localhost:5678/webhook/abc/webhook'),
			/public HTTPS/,
		);
		assert.deepEqual(api.urls(), []);
	});

	it('says what the API refused', async () => {
		const request = async (method) =>
			method === 'GET'
				? { status: 200, body: { destinations: [] } }
				: { status: 400, body: { error: 'validation', reason: 'invalid_url' } };
		await assert.rejects(register(request, 'src', PRODUCTION), /400 invalid_url/);
	});
});

describe('testing a workflow on a plan with one destination', () => {
	it('borrows the production destination and gives it back', async () => {
		const api = fakeApi({ urls: [PRODUCTION] });
		await register(api.request, 'src', TEST);
		assert.deepEqual(api.urls(), [TEST]);
		await unregister(api.request, 'src', TEST);
		assert.deepEqual(api.urls(), [PRODUCTION]);
	});

	it('leaves production in place when the plan has room for both', async () => {
		const api = fakeApi({ allowed: 3, urls: [PRODUCTION] });
		await register(api.request, 'src', TEST);
		assert.deepEqual(api.urls(), [PRODUCTION, TEST]);
		await unregister(api.request, 'src', TEST);
		assert.deepEqual(api.urls(), [PRODUCTION]);
	});

	it('keeps events for the workflow after its first test, before it is active', async () => {
		const api = fakeApi();
		await register(api.request, 'src', TEST);
		await unregister(api.request, 'src', TEST);
		assert.deepEqual(api.urls(), [PRODUCTION]);
	});

	it('takes the destination back if a test never cleaned up', async () => {
		const api = fakeApi({ urls: [TEST] });
		await register(api.request, 'src', PRODUCTION);
		assert.deepEqual(api.urls(), [PRODUCTION]);
	});
});

describe('finding the signing secrets of a delivery', () => {
	const request = async (method, path) =>
		path.endsWith('/signing-secret')
			? { status: 200, body: { signing_secret: `whsec_${path.split('/')[5]}` } }
			: {
					status: 200,
					body: {
						destinations: [
							{ id: 'live', url: PRODUCTION },
							{ id: 'trial', url: TEST },
							{ id: 'other', url: 'https://app.example.com/hooks' },
						],
					},
				};

	it('covers the test URL, which n8n does not tell the webhook about', async () => {
		assert.deepEqual(await signingSecrets(request, 'src', PRODUCTION), [
			'whsec_live',
			'whsec_trial',
		]);
	});
});

describe('turning a workflow off', () => {
	it('keeps the destination, so events are retried until it is back', async () => {
		const api = fakeApi({ urls: [PRODUCTION] });
		await unregister(api.request, 'src', PRODUCTION);
		assert.deepEqual(api.urls(), [PRODUCTION]);
	});
});
