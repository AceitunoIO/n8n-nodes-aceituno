export interface ApiResponse {
	status: number;
	body: unknown;
}

export type ApiRequest = (
	method: 'GET' | 'POST' | 'PUT' | 'DELETE',
	path: string,
	body?: { url: string },
) => Promise<ApiResponse>;

export interface Destination {
	id: string;
	url: string;
}

const TEST_PATH = '/webhook-test/';
const PRODUCTION_PATH = '/webhook/';

const isTestUrl = (url: string) => url.includes(TEST_PATH);

const twinOf = (url: string) =>
	isTestUrl(url)
		? url.replace(TEST_PATH, PRODUCTION_PATH)
		: url.replace(PRODUCTION_PATH, TEST_PATH);

const destinationsPath = (sourceId: string) =>
	`/v1/sources/${encodeURIComponent(sourceId)}/destinations`;

function refusal(response: ApiResponse): Error {
	const reason = (response.body as { reason?: string } | undefined)?.reason ?? '';
	return new Error(`Aceituno answered ${response.status} ${reason}`.trim());
}

async function expectSuccess(response: Promise<ApiResponse>): Promise<ApiResponse> {
	const answer = await response;
	if (answer.status >= 300) throw refusal(answer);
	return answer;
}

export async function listDestinations(
	request: ApiRequest,
	sourceId: string,
): Promise<Destination[]> {
	const { body } = await expectSuccess(request('GET', destinationsPath(sourceId)));
	return (body as { destinations: Destination[] }).destinations;
}

export async function signingSecrets(
	request: ApiRequest,
	sourceId: string,
	url: string,
): Promise<string[]> {
	const own = (await listDestinations(request, sourceId)).filter(
		(destination) => destination.url === url || destination.url === twinOf(url),
	);
	return Promise.all(
		own.map(async (destination) => {
			const { body } = await expectSuccess(
				request('GET', `${destinationsPath(sourceId)}/${destination.id}/signing-secret`),
			);
			return (body as { signing_secret: string }).signing_secret;
		}),
	);
}

export async function isRegistered(
	request: ApiRequest,
	sourceId: string,
	url: string,
): Promise<boolean> {
	const destinations = await listDestinations(request, sourceId);
	return destinations.some((destination) => destination.url === url);
}

async function repoint(request: ApiRequest, sourceId: string, id: string, url: string) {
	await expectSuccess(request('PUT', `${destinationsPath(sourceId)}/${id}`, { url }));
}

export async function register(request: ApiRequest, sourceId: string, url: string): Promise<void> {
	if (!url.startsWith('https://')) {
		throw new Error(
			`Aceituno can only deliver to a public HTTPS address, and this n8n gives ${url}. Set WEBHOOK_URL to your public address.`,
		);
	}

	const destinations = await listDestinations(request, sourceId);
	if (destinations.some((destination) => destination.url === url)) return;

	const twin = destinations.find((destination) => destination.url === twinOf(url));
	if (twin && !isTestUrl(url)) return repoint(request, sourceId, twin.id, url);

	const added = await request('POST', destinationsPath(sourceId), { url });
	if (added.status < 300) return;

	const full = (added.body as { reason?: string }).reason === 'destination_limit_reached';
	if (!full) throw refusal(added);
	if (twin) return repoint(request, sourceId, twin.id, url);

	const taken = destinations.map((destination) => destination.url).join(', ');
	throw new Error(
		`This source already delivers to ${taken} and your plan allows no more. Remove that destination in Aceituno or choose another source.`,
	);
}

export async function unregister(
	request: ApiRequest,
	sourceId: string,
	url: string,
): Promise<void> {
	if (!isTestUrl(url)) return;

	const destinations = await listDestinations(request, sourceId);
	const own = destinations.find((destination) => destination.url === url);
	if (!own) return;

	const production = twinOf(url);
	if (destinations.some((destination) => destination.url === production)) {
		await expectSuccess(request('DELETE', `${destinationsPath(sourceId)}/${own.id}`));
		return;
	}
	await repoint(request, sourceId, own.id, production);
}
