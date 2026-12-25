import {
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IHookFunctions,
	type ILoadOptionsFunctions,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import {
	isRegistered,
	register,
	signingSecrets,
	unregister,
	type ApiRequest,
} from './registration';
import { isSignedByAceituno } from './signature';

type Context = IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

function apiOf(context: Context): ApiRequest {
	return async (method, path, body) => {
		const { baseUrl } = await context.getCredentials<{ baseUrl: string }>('aceitunoApi');
		const response = await context.helpers.httpRequestWithAuthentication.call(
			context,
			'aceitunoApi',
			{
				method,
				url: `${baseUrl.replace(/\/$/, '')}${path}`,
				body,
				json: true,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
			},
		);
		return { status: response.statusCode, body: response.body };
	};
}

async function failing<T>(context: IHookFunctions, work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		throw new NodeOperationError(context.getNode(), error as Error);
	}
}

export class AceitunoTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Aceituno Trigger',
		name: 'aceitunoTrigger',
		icon: { light: 'file:aceituno.svg', dark: 'file:aceituno.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'Webhooks kept and retried',
		description: 'Starts the workflow from webhooks that Aceituno stores and retries',
		defaults: { name: 'Aceituno Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'aceitunoApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName:
					'Give your provider the ingest URL of the source. Turning the workflow off keeps the destination, so events are retried until it is back.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Source Name or ID',
				name: 'sourceId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getSources' },
				default: '',
				required: true,
				description:
					'The Aceituno source to receive from. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	};

	methods = {
		loadOptions: {
			async getSources(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { status, body } = await apiOf(this)('GET', '/v1/sources');
				if (status >= 300) {
					throw new NodeOperationError(this.getNode(), `Aceituno answered ${status}`);
				}
				const { sources } = body as { sources: Array<{ id: string; name: string }> };
				return sources.map((source) => ({ name: source.name, value: source.id }));
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const sourceId = this.getNodeParameter('sourceId') as string;
				const url = this.getNodeWebhookUrl('default') as string;
				return failing(this, () => isRegistered(apiOf(this), sourceId, url));
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const sourceId = this.getNodeParameter('sourceId') as string;
				const url = this.getNodeWebhookUrl('default') as string;
				await failing(this, () => register(apiOf(this), sourceId, url));
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const sourceId = this.getNodeParameter('sourceId') as string;
				const url = this.getNodeWebhookUrl('default') as string;
				await failing(this, () => unregister(apiOf(this), sourceId, url));
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		if (!request.rawBody) await request.readRawBody();

		const sourceId = this.getNodeParameter('sourceId') as string;
		const url = this.getNodeWebhookUrl('default') as string;
		const headers = this.getHeaderData();
		const data = this.getWorkflowStaticData('node') as IDataObject;
		const signed = () =>
			((data.secrets ?? []) as string[]).some((secret) =>
				isSignedByAceituno(request.rawBody, headers, secret),
			);

		if (!signed()) {
			data.secrets = await signingSecrets(apiOf(this), sourceId, url);
			if (!signed()) {
				this.getResponseObject().status(401).send('Invalid signature').end();
				return { noWebhookResponse: true };
			}
		}

		return {
			workflowData: [
				this.helpers.returnJsonArray({
					headers,
					query: this.getQueryData(),
					body: this.getBodyData(),
				}),
			],
		};
	}
}
