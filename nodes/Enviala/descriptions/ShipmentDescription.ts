import type { INodeProperties } from 'n8n-workflow';

const show = (operation: string[]) => ({ show: { resource: ['shipment'], operation } });

export const SHIPMENT_STATUSES = [
	{ name: 'Cancelled', value: 'CANCELLED' },
	{ name: 'Delivered', value: 'DELIVERED' },
	{ name: 'Draft', value: 'DRAFT' },
	{ name: 'Failed Attempt', value: 'FAILED_ATTEMPT' },
	{ name: 'In Transit', value: 'IN_TRANSIT' },
	{ name: 'Lost', value: 'LOST' },
	{ name: 'Out for Delivery', value: 'OUT_FOR_DELIVERY' },
	{ name: 'Pending Pickup', value: 'PENDING_PICKUP' },
	{ name: 'Picked Up', value: 'PICKED_UP' },
	{ name: 'Ready for Carrier', value: 'PREPARADO_PARA_TRANSPORTADORA' },
	{ name: 'Returned', value: 'RETURNED' },
	{ name: 'Returning to Sender', value: 'RETURNED_IN_TRANSIT' },
];

export const shipmentOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['shipment'] } },
		options: [
			{
				name: 'Cancel',
				value: 'cancel',
				description: 'Cancel a shipment and void its tracking number before pickup',
				action: 'Cancel a shipment',
			},
			{
				name: 'Create',
				value: 'create',
				description: 'Create a shipment and generate its tracking number (guía)',
				action: 'Create a shipment',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a shipment by its envíala ID',
				action: 'Get a shipment',
			},
			{
				name: 'Get Label',
				value: 'getLabel',
				description: 'Download the shipping label as a PDF file',
				action: 'Get the label of a shipment',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many shipments, optionally filtered by order number, tracking number or status',
				action: 'Get many shipments',
			},
			{
				name: 'Get Tracking Events',
				value: 'getEvents',
				description: 'Get the tracking history of a shipment',
				action: 'Get the tracking events of a shipment',
			},
		],
		default: 'create',
	},
];

const shipmentIdField = (operation: string[]): INodeProperties => ({
	displayName: 'Shipment ID',
	name: 'shipmentId',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. 8f3c2a10-5b7e-4d21-9c3a-1e2f3a4b5c6d',
	description: 'The envíala ID of the shipment (the ID field of a shipment)',
	displayOptions: show(operation),
});

export const shipmentFields: INodeProperties[] = [
	/* -------------------------------------------------------------------------- */
	/*                                shipment:create                             */
	/* -------------------------------------------------------------------------- */
	{
		displayName: 'Carrier Name or ID',
		name: 'carrierSlug',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getCarriers' },
		required: true,
		default: '',
		description:
			'Carrier that will deliver the package. Use the Quote resource to compare prices first. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Recipient Name',
		name: 'recipientName',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Laura Gómez',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Recipient Phone',
		name: 'recipientPhone',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 3104567890',
		description: 'Colombian mobile number: 10 digits starting with 3. +57 is accepted.',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Recipient Address',
		name: 'recipientAddress',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Calle 45 # 12-30, Apto 502',
		displayOptions: show(['create']),
	},
	{
		displayName: 'City',
		name: 'recipientCity',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Medellín',
		description: 'Colombian city or municipality of the recipient',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Department',
		name: 'recipientDepartment',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Antioquia',
		description: 'Colombian department of the recipient (for Bogotá use "Bogotá D.C.")',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Product Description',
		name: 'productDescription',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Running shoes size 38',
		description: 'What is inside the package (2 to 200 characters)',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Weight (Kg)',
		name: 'weight',
		type: 'number',
		required: true,
		default: 1,
		typeOptions: { minValue: 0.1, maxValue: 30, numberPrecision: 2 },
		description: 'Package weight in kilograms, up to 30',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Declared Value',
		name: 'declaredValue',
		type: 'number',
		required: true,
		default: 0,
		typeOptions: { minValue: 0, numberPrecision: 0 },
		description: 'Declared value of the goods in Colombian pesos (COP)',
		displayOptions: show(['create']),
	},
	{
		displayName: 'Payment Type',
		name: 'shipmentType',
		type: 'options',
		default: 'COD',
		options: [
			{
				name: 'Cash on Delivery',
				value: 'COD',
				description: 'The carrier collects the amount from the recipient',
			},
			{
				name: 'Prepaid',
				value: 'PREPAID',
				description: 'Shipping is charged to your envíala wallet',
			},
		],
		displayOptions: show(['create']),
	},
	{
		displayName: 'Amount to Collect',
		name: 'codAmount',
		type: 'number',
		required: true,
		default: 0,
		typeOptions: { minValue: 1, maxValue: 10000000, numberPrecision: 0 },
		description: 'Amount in COP the carrier collects from the recipient',
		displayOptions: { show: { resource: ['shipment'], operation: ['create'], shipmentType: ['COD'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(['create']),
		options: [
			{
				displayName: 'Delivery Notes',
				name: 'deliveryNotes',
				type: 'string',
				typeOptions: { rows: 2 },
				default: '',
				description: 'Directions for the courier, such as tower or apartment (up to 1,000 characters)',
			},
			{
				displayName: 'Height (Cm)',
				name: 'height',
				type: 'number',
				default: 0,
				description: 'Fill in length, width and height together',
			},
			{
				displayName: 'Insurance',
				name: 'insuranceTier',
				type: 'options',
				default: 'NONE',
				description: 'Shipment insurance (cash on delivery shipments only)',
				options: [
					{ name: 'None', value: 'NONE' },
					{ name: 'Basic', value: 'BASIC' },
					{ name: 'Plus', value: 'PRO' },
				],
			},
			{
				displayName: 'Length (Cm)',
				name: 'length',
				type: 'number',
				default: 0,
				description: 'Fill in length, width and height together',
			},
			{
				displayName: 'Order Number',
				name: 'externalId',
				type: 'string',
				default: '',
				description:
					'Your store order number. Recommended: it links the shipment to your order and prevents duplicate shipments if the workflow is retried.',
			},
			{
				displayName: 'Postal Code',
				name: 'zip',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Recipient Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
			},
			{
				displayName: 'UTM Campaign',
				name: 'utmCampaign',
				type: 'string',
				default: '',
			},
			{
				displayName: 'UTM Source',
				name: 'utmSource',
				type: 'string',
				default: '',
				placeholder: 'e.g. facebook',
			},
			{
				displayName: 'Width (Cm)',
				name: 'width',
				type: 'number',
				default: 0,
				description: 'Fill in length, width and height together',
			},
		],
	},

	/* -------------------------------------------------------------------------- */
	/*                   shipment:get / cancel / getLabel / getEvents             */
	/* -------------------------------------------------------------------------- */
	shipmentIdField(['get', 'cancel', 'getLabel', 'getEvents']),
	{
		displayName: 'Label Format',
		name: 'labelFormat',
		type: 'options',
		default: '10x15',
		options: [
			{ name: '10 X 15 Cm (Thermal Printer)', value: '10x15' },
			{ name: 'Letter Size', value: 'carta' },
		],
		displayOptions: show(['getLabel']),
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		hint: 'The name of the output binary field to put the PDF in',
		displayOptions: show(['getLabel']),
	},

	/* -------------------------------------------------------------------------- */
	/*                                shipment:getAll                             */
	/* -------------------------------------------------------------------------- */
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show(['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		default: 50,
		typeOptions: { minValue: 1 },
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['shipment'], operation: ['getAll'], returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show(['getAll']),
		options: [
			{
				displayName: 'Created After',
				name: 'dateFrom',
				type: 'dateTime',
				default: '',
			},
			{
				displayName: 'Created Before',
				name: 'dateTo',
				type: 'dateTime',
				default: '',
			},
			{
				displayName: 'Order Number',
				name: 'externalId',
				type: 'string',
				default: '',
				description: 'Your store order number (exact match)',
			},
			{
				displayName: 'Recipient Name',
				name: 'search',
				type: 'string',
				default: '',
				description: 'Part of the recipient name',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'PENDING_PICKUP',
				options: SHIPMENT_STATUSES,
			},
			{
				displayName: 'Tracking Number',
				name: 'guia',
				type: 'string',
				default: '',
				description: 'Carrier tracking number (guía), exact match',
			},
		],
	},
];
