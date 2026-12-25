import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 300;

export function isSignedByAceituno(
	body: Buffer,
	headers: Record<string, string | string[] | undefined>,
	secret: string,
	now = Date.now() / 1000,
): boolean {
	const id = headers['webhook-id'];
	const timestamp = Number(headers['webhook-timestamp']);
	if (!id || !(Math.abs(now - timestamp) <= TOLERANCE_SECONDS)) return false;

	const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
	const hmac = createHmac('sha256', key).update(`${id}.${timestamp}.`).update(body);
	const expected = Buffer.from(`v1,${hmac.digest('base64')}`);

	return String(headers['webhook-signature'] ?? '')
		.split(' ')
		.some((entry) => {
			const received = Buffer.from(entry);
			return received.length === expected.length && timingSafeEqual(received, expected);
		});
}
