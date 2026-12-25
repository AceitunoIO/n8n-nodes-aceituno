import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class AceitunoApi implements ICredentialType {
	name = 'aceitunoApi';

	displayName = 'Aceituno API';

	icon: Icon = {
		light: 'file:../nodes/AceitunoTrigger/aceituno.svg',
		dark: 'file:../nodes/AceitunoTrigger/aceituno.dark.svg',
	};

	documentationUrl = 'https://aceituno.io/docs/api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'Create one on the account page of Aceituno. It starts with ace_.',
		},
		{
			displayName: 'API URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.aceituno.io',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: { Authorization: '=Bearer {{$credentials.apiKey}}' },
		},
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.baseUrl}}', url: '/v1/sources' },
	};
}
