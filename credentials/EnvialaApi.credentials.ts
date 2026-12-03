import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class EnvialaApi implements ICredentialType {
	name = 'envialaApi';

	displayName = 'Envíala API';

	icon: Icon = { light: 'file:../icons/enviala.svg', dark: 'file:../icons/enviala.dark.svg' };

	documentationUrl = 'https://www.enviala.co/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Create it in envíala under Settings → Developers. Keys starting with env_live_ create real shipments; keys starting with env_test_ use the sandbox (no real carrier, no wallet charges). Give the key the scopes your workflow needs, including webhooks:manage for the trigger.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.enviala.co/api/v1',
			url: '/transportadoras',
			method: 'GET',
		},
	};
}
