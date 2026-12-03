import type { INodeProperties } from 'n8n-workflow';

/* -------------------------------------------------------------------------- */
/*                                   quote                                    */
/* -------------------------------------------------------------------------- */
const showQuote = { show: { resource: ['quote'], operation: ['calculate'] } };

export const quoteOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['quote'] } },
		options: [
			{
				name: 'Calculate',
				value: 'calculate',
				description:
					'Get the all-inclusive shipping cost of each available carrier, without creating a shipment',
				action: 'Calculate a shipping quote',
			},
		],
		default: 'calculate',
	},
];

export const quoteFields: INodeProperties[] = [
	{
		displayName: 'City',
		name: 'destinationCity',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Cali',
		description: 'Destination city or municipality',
		displayOptions: showQuote,
	},
	{
		displayName: 'Department',
		name: 'destinationDept',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Valle del Cauca',
		description: 'Destination department',
		displayOptions: showQuote,
	},
	{
		displayName: 'Weight (Kg)',
		name: 'weight',
		type: 'number',
		required: true,
		default: 1,
		typeOptions: { minValue: 0.1, maxValue: 30, numberPrecision: 2 },
		displayOptions: showQuote,
	},
	{
		displayName: 'Payment Type',
		name: 'shipmentType',
		type: 'options',
		default: 'COD',
		options: [
			{ name: 'Cash on Delivery', value: 'COD' },
			{ name: 'Prepaid', value: 'PREPAID' },
		],
		displayOptions: showQuote,
	},
	{
		displayName: 'Amount to Collect',
		name: 'codAmount',
		type: 'number',
		required: true,
		default: 0,
		typeOptions: { minValue: 1, maxValue: 10000000, numberPrecision: 0 },
		description: 'Amount in COP to collect on delivery',
		displayOptions: { show: { resource: ['quote'], operation: ['calculate'], shipmentType: ['COD'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: showQuote,
		options: [
			{
				displayName: 'Address',
				name: 'destinationAddress',
				type: 'string',
				default: '',
				description: 'Street address. Needed to get a same-day quote from Envíala Express (Bogotá).',
			},
		],
	},
	{
		displayName: 'Split Into Items',
		name: 'splitIntoItems',
		type: 'boolean',
		default: false,
		description:
			'Whether to output one item per carrier quote instead of a single item with all the quotes',
		displayOptions: showQuote,
	},
];

/* -------------------------------------------------------------------------- */
/*                                deliveryIssue                               */
/* -------------------------------------------------------------------------- */
export const deliveryIssueOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['deliveryIssue'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get open or resolved delivery issues (novedades)',
				action: 'Get many delivery issues',
			},
			{
				name: 'Resolve',
				value: 'resolve',
				description: 'Resolve an open delivery issue: reschedule, retry or return',
				action: 'Resolve a delivery issue',
			},
		],
		default: 'getAll',
	},
];

export const deliveryIssueFields: INodeProperties[] = [
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		default: 'open',
		options: [
			{ name: 'Open', value: 'open' },
			{ name: 'Resolved', value: 'resolved' },
			{ name: 'All', value: 'all' },
		],
		displayOptions: { show: { resource: ['deliveryIssue'], operation: ['getAll'] } },
	},
	{
		displayName: 'Shipment ID',
		name: 'shipmentId',
		type: 'string',
		default: '',
		description: 'Only return the delivery issues of this shipment (envíala ID). Leave empty for all.',
		displayOptions: { show: { resource: ['deliveryIssue'], operation: ['getAll'] } },
	},
	{
		displayName: 'Delivery Issue ID',
		name: 'noveltyId',
		type: 'string',
		required: true,
		default: '',
		description: 'ID of the open delivery issue, for example from the envíala Trigger "Delivery Issue" event',
		displayOptions: { show: { resource: ['deliveryIssue'], operation: ['resolve'] } },
	},
	{
		displayName: 'Resolution',
		name: 'resolution',
		type: 'options',
		required: true,
		default: 'REAGENDAR',
		options: [
			{ name: 'Reschedule the Delivery', value: 'REAGENDAR' },
			{ name: 'Retry the Delivery', value: 'INSISTIR' },
			{ name: 'Return to Sender', value: 'DEVOLVER' },
		],
		displayOptions: { show: { resource: ['deliveryIssue'], operation: ['resolve'] } },
	},
	{
		displayName: 'Note',
		name: 'note',
		type: 'string',
		typeOptions: { rows: 2 },
		default: '',
		description: 'Extra details for the carrier, such as a corrected address or a new delivery time',
		displayOptions: { show: { resource: ['deliveryIssue'], operation: ['resolve'] } },
	},
];

/* -------------------------------------------------------------------------- */
/*                                  manifest                                  */
/* -------------------------------------------------------------------------- */
export const manifestOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['manifest'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create pickup manifests for shipments waiting for pickup, grouped by carrier',
				action: 'Create a manifest',
			},
		],
		default: 'create',
	},
];

export const manifestFields: INodeProperties[] = [
	{
		displayName: 'Shipment IDs',
		name: 'shipmentIds',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. id1, id2, id3',
		description:
			'Comma-separated envíala IDs of shipments with a tracking number that are waiting for pickup. You can also pass an array with an expression.',
		displayOptions: { show: { resource: ['manifest'], operation: ['create'] } },
	},
];

/* -------------------------------------------------------------------------- */
/*                                   wallet                                   */
/* -------------------------------------------------------------------------- */
export const walletOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['wallet'] } },
		options: [
			{
				name: 'Get Balance',
				value: 'getBalance',
				description: 'Get the current balance of your envíala wallet in COP (read-only)',
				action: 'Get the wallet balance',
			},
		],
		default: 'getBalance',
	},
];
