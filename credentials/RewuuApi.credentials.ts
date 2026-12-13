import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export const REWUU_DEFAULT_BASE_URL = 'https://rewuu.com/api/rest/v1';

/**
 * A Rewuu API key, made by a business owner in Rewuu under Settings -> Integrations -> API keys.
 * The key alone decides which business a call belongs to, so no operation names a business.
 */
export class RewuuApi implements ICredentialType {
	name = 'rewuuApi';

	displayName = 'Rewuu API';

	icon = { light: 'file:../nodes/Rewuu/rewuu.svg', dark: 'file:../nodes/Rewuu/rewuu.dark.svg' } as const;

	documentationUrl = 'https://rewuu.com/docs/api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'rwu_...',
			description:
				'The API key from Rewuu, under Settings -> Integrations -> API keys. A read-only key can read forms and conversations; a full-access key can also make forms and manage webhooks.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: REWUU_DEFAULT_BASE_URL,
			required: true,
			description: 'The address of the Rewuu REST API. Leave this as it is unless Rewuu tells you otherwise.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// GET /me names the business the key belongs to, which is what the connection is labelled with.
	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/me',
			method: 'GET',
		},
	};
}
