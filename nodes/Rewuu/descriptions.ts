import type { INodeProperties } from 'n8n-workflow';

const RESOURCE = 'resource';

export const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: RESOURCE,
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Account', value: 'account' },
		{ name: 'Conversation', value: 'conversation' },
		{ name: 'Form', value: 'form' },
		{ name: 'Withdrawal', value: 'withdrawal' },
	],
	default: 'form',
};

export const accountOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { [RESOURCE]: ['account'] } },
		options: [
			{
				name: 'Get Current Business',
				value: 'get',
				action: 'Get the current business',
				description: 'Read the business the API key belongs to, and what the key may do',
			},
		],
		default: 'get',
	},
];

export const formOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { [RESOURCE]: ['form'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a form',
				description: 'Make and publish a feedback form, and return its link',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a form',
				description: 'Read one feedback form',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many forms',
				description: 'Read the business’s feedback forms, newest first',
			},
			{
				name: 'Get Options',
				value: 'getOptions',
				action: 'Get the form choices',
				description: 'Read the first-question languages, tones, name formats and rule sets a form can use',
			},
		],
		default: 'create',
	},
];

const showForm = (operation: string[]) => ({ show: { [RESOURCE]: ['form'], operation } });

export const formFields: INodeProperties[] = [
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		required: true,
		displayOptions: showForm(['create']),
		placeholder: 'e.g. Café visits',
		description: 'The form’s name in Rewuu, up to 60 characters',
	},
	{
		displayName: 'Purpose',
		name: 'purpose',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		required: true,
		displayOptions: showForm(['create']),
		placeholder: 'e.g. How guests found their visit',
		description: 'What you want to learn from customers, up to 200 characters',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: showForm(['create']),
		options: [
			{
				displayName: 'Ask for Email',
				name: 'offerEmail',
				type: 'boolean',
				default: false,
				description: 'Whether customers may leave an email address at the end',
			},
			{
				displayName: 'Ask for Name',
				name: 'offerName',
				type: 'boolean',
				default: false,
				description: 'Whether customers may leave their name at the end',
			},
			{
				displayName: 'Ask for Phone Number',
				name: 'offerPhone',
				type: 'boolean',
				default: false,
				description: 'Whether customers may leave a phone number at the end',
			},
			{
				displayName: 'Custom Field Names',
				name: 'customFieldNames',
				type: 'string',
				default: '',
				placeholder: 'e.g. Order number, Table',
				description:
					'Up to three optional text fields, separated by commas. Each entry is the name customers see for that field.',
			},
			{
				displayName: 'First Question Language Name or ID',
				name: 'openingQuestionLanguage',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getOpeningQuestionLanguages' },
				default: '',
				description: 'The language of the first question. Follow-up questions follow the customer’s own language. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Name Format Name or ID',
				name: 'nameFormat',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getNameFormats' },
				default: '',
				description: 'How the name is asked for, when Ask for Name is on. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Require Country Code',
				name: 'phoneCountryCodeRequired',
				type: 'boolean',
				default: false,
				description: 'Whether a phone number must include its country code',
			},
			{
				displayName: 'Responses to Collect',
				name: 'responseLimit',
				type: 'number',
				default: 0,
				description: 'The most conversations this form takes. Leave at 0 for no limit of its own.',
			},
			{
				displayName: 'Rule Sets to Switch Off',
				name: 'excludedRuleSetIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getRuleSets' },
				default: [],
				description: 'Rule sets for all forms that this form alone does not use. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Rule Sets to Use',
				name: 'ruleSetIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getRuleSets' },
				default: [],
				description: 'Rule sets to use on this form, beside the ones already marked for all forms. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Tone Name or ID',
				name: 'tone',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getTones' },
				default: '',
				description: 'How Rewuu sounds when it asks. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Valid From',
				name: 'validFrom',
				type: 'dateTime',
				default: '',
				description: 'When the form opens. Set both dates to schedule a form, or neither to keep it always open.',
			},
			{
				displayName: 'Valid Until',
				name: 'validUntil',
				type: 'dateTime',
				default: '',
				description: 'When the form closes',
			},
		],
	},
	{
		displayName: 'Request ID',
		name: 'requestId',
		type: 'string',
		default: '',
		displayOptions: showForm(['create']),
		placeholder: 'e.g. 3f1b7c2e-6a4d-4c1f-9b2e-5d8a7c6b4e10',
		description:
			'A UUID unique to what started this run. Sending the same one again returns the form it made instead of making another. Leave empty to make a new form each time.',
	},
	{
		displayName: 'Form Name or ID',
		name: 'formId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getForms' },
		default: '',
		required: true,
		displayOptions: showForm(['get']),
		description: 'The form to read. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: showForm(['getAll']),
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: { show: { [RESOURCE]: ['form'], operation: ['getAll'], returnAll: [false] } },
		description: 'Max number of results to return',
	},
];

export const conversationOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { [RESOURCE]: ['conversation'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get a conversation',
				description: 'Read one conversation, with the questions and answers the business reads',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many conversations',
				description: 'Read the conversations that reached the business, newest first',
			},
		],
		default: 'getAll',
	},
];

const showConversation = (operation: string[]) => ({
	show: { [RESOURCE]: ['conversation'], operation },
});

export const conversationFields: INodeProperties[] = [
	{
		displayName: 'Conversation ID',
		name: 'conversationId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: showConversation(['get']),
		description: 'The ID Rewuu gave the conversation, as it appears in the Inbox and in webhook events',
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: showConversation(['getAll']),
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: {
			show: { [RESOURCE]: ['conversation'], operation: ['getAll'], returnAll: [false] },
		},
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: showConversation(['getAll']),
		options: [
			{
				displayName: 'Form Name or ID',
				name: 'formId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getForms' },
				default: '',
				description: 'Only this form’s conversations. Leave empty for every form. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Since',
				name: 'since',
				type: 'dateTime',
				default: '',
				description: 'Only conversations that reached the business at or after this time',
			},
		],
	},
];

export const withdrawalOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { [RESOURCE]: ['withdrawal'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many withdrawals',
				description:
					'Read the conversations customers withdrew, by ID and time only, so you can remove what you kept of them',
			},
		],
		default: 'getAll',
	},
];

export const withdrawalFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: { show: { [RESOURCE]: ['withdrawal'] } },
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: {
			show: { [RESOURCE]: ['withdrawal'], returnAll: [false] },
		},
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { [RESOURCE]: ['withdrawal'] } },
		options: [
			{
				displayName: 'Form Name or ID',
				name: 'formId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getForms' },
				default: '',
				description: 'Only this form’s withdrawals. Leave empty for every form. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	},
];
