import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type JsonObject,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

import {
	envialaApiDownload,
	envialaApiRequest,
	hasValue,
	withTrackingUrl,
} from './GenericFunctions';
import { shipmentFields, shipmentOperations } from './descriptions/ShipmentDescription';
import {
	deliveryIssueFields,
	deliveryIssueOperations,
	manifestFields,
	manifestOperations,
	quoteFields,
	quoteOperations,
	walletOperations,
} from './descriptions/OtherDescriptions';

/** Small deterministic hash (FNV-1a, 32 bits ×2) for idempotency keys. Not for security. */
export function fingerprint(value: string): string {
	let h1 = 0x811c9dc5;
	let h2 = 0x01000193;
	for (let i = 0; i < value.length; i++) {
		const c = value.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
		h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
	}
	return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/**
 * Idempotency-Key for "create shipment": order number + fingerprint of the body, so a retry
 * with the same data never creates a second guía, but a corrected retry after a 422 still works.
 */
export function idempotencyKeyFor(externalId: string, body: IDataObject): string {
	const ext = externalId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
	return `n8n-${ext}-${fingerprint(JSON.stringify(body))}`;
}

export function toIdList(value: unknown): string[] {
	const raw = Array.isArray(value) ? value : String(value ?? '').split(',');
	return [...new Set(raw.map((v) => String(v).trim()).filter(Boolean))];
}

export class Enviala implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'envíala',
		name: 'enviala',
		icon: { light: 'file:../../icons/enviala.svg', dark: 'file:../../icons/enviala.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create cash-on-delivery shipments with Colombian carriers, quote, track and resolve delivery issues with envíala',
		defaults: {
			name: 'envíala',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'envialaApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Delivery Issue', value: 'deliveryIssue' },
					{ name: 'Manifest', value: 'manifest' },
					{ name: 'Quote', value: 'quote' },
					{ name: 'Shipment', value: 'shipment' },
					{ name: 'Wallet', value: 'wallet' },
				],
				default: 'shipment',
			},
			...shipmentOperations,
			...shipmentFields,
			...quoteOperations,
			...quoteFields,
			...deliveryIssueOperations,
			...deliveryIssueFields,
			...manifestOperations,
			...manifestFields,
			...walletOperations,
		],
	};

	methods = {
		loadOptions: {
			async getCarriers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const data = await envialaApiRequest.call(this, 'GET', '/transportadoras');
				const items = (Array.isArray(data.items) ? data.items : []) as IDataObject[];
				return items.map((c) => ({ name: String(c.name ?? c.slug), value: String(c.slug) }));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const results: INodeExecutionData[] = [];
				const pushJson = (json: IDataObject | IDataObject[]) => {
					for (const j of Array.isArray(json) ? json : [json]) {
						results.push({ json: j, pairedItem: { item: i } });
					}
				};

				if (resource === 'shipment') {
					if (operation === 'create') {
						pushJson(withTrackingUrl(await createShipment.call(this, i)));
					} else if (operation === 'get') {
						const id = encodeURIComponent(this.getNodeParameter('shipmentId', i) as string);
						pushJson(withTrackingUrl(await envialaApiRequest.call(this, 'GET', `/envios/${id}`)));
					} else if (operation === 'getAll') {
						pushJson((await getManyShipments.call(this, i)).map(withTrackingUrl));
					} else if (operation === 'cancel') {
						const id = encodeURIComponent(this.getNodeParameter('shipmentId', i) as string);
						pushJson(
							withTrackingUrl(
								await envialaApiRequest.call(this, 'POST', `/envios/${id}/cancelar`, {}),
							),
						);
					} else if (operation === 'getEvents') {
						const id = encodeURIComponent(this.getNodeParameter('shipmentId', i) as string);
						const data = await envialaApiRequest.call(this, 'GET', `/envios/${id}/eventos`);
						pushJson({
							shipmentId: this.getNodeParameter('shipmentId', i) as string,
							currentStatus: data.currentStatus ?? null,
							events: (data.events ?? []) as IDataObject[],
						});
					} else if (operation === 'getLabel') {
						const shipmentId = this.getNodeParameter('shipmentId', i) as string;
						const format = this.getNodeParameter('labelFormat', i) as string;
						const property = this.getNodeParameter('binaryPropertyName', i) as string;
						const { data, headers } = await envialaApiDownload.call(
							this,
							`/envios/${encodeURIComponent(shipmentId)}/etiqueta`,
							{ formato: format },
						);
						const binary = await this.helpers.prepareBinaryData(
							data,
							`label-${shipmentId}.pdf`,
							'application/pdf',
						);
						results.push({
							json: {
								shipmentId,
								format,
								labelSource: headers['x-enviala-label-source'] ?? null,
								labelCount: headers['x-label-count'] ? Number(headers['x-label-count']) : null,
							},
							binary: { [property]: binary },
							pairedItem: { item: i },
						});
					}
				} else if (resource === 'quote') {
					const data = await calculateQuote.call(this, i);
					const quotes = ((data.quotes ?? []) as IDataObject[])
						.slice()
						.sort((a, b) => Number(a.total) - Number(b.total));
					if (this.getNodeParameter('splitIntoItems', i) as boolean) {
						pushJson(quotes.map((q) => ({ ...q, isTest: !!data.isTest })));
					} else {
						const cheapest = quotes.find((q) => q.isCheapest) ?? quotes[0] ?? null;
						const fastest = quotes.find((q) => q.isFastest) ?? null;
						pushJson({
							cheapestCarrier: cheapest ? (cheapest.carrierSlug as string) : null,
							cheapestTotal: cheapest ? (cheapest.total as number) : null,
							fastestCarrier: fastest ? (fastest.carrierSlug as string) : null,
							fastestTotal: fastest ? (fastest.total as number) : null,
							quotes,
							unavailable: (data.unavailable ?? []) as IDataObject[],
							isTest: !!data.isTest,
						});
					}
				} else if (resource === 'deliveryIssue') {
					if (operation === 'getAll') {
						const status = this.getNodeParameter('status', i) as string;
						const shipmentId = (this.getNodeParameter('shipmentId', i, '') as string).trim();
						const endpoint = shipmentId
							? `/envios/${encodeURIComponent(shipmentId)}/novedades`
							: '/novedades';
						const qs: IDataObject = {};
						if (!shipmentId && status !== 'all') qs.status = status;
						const data = await envialaApiRequest.call(this, 'GET', endpoint, undefined, qs);
						let list = (data.items ?? []) as IDataObject[];
						if (shipmentId && status !== 'all') {
							list = list.filter((n) => String(n.status).toLowerCase() === status);
						}
						pushJson(list);
					} else if (operation === 'resolve') {
						const id = encodeURIComponent(this.getNodeParameter('noveltyId', i) as string);
						const body: IDataObject = { action: this.getNodeParameter('resolution', i) as string };
						const note = (this.getNodeParameter('note', i, '') as string).trim();
						if (note) body.note = note;
						pushJson(await envialaApiRequest.call(this, 'POST', `/novedades/${id}/resolver`, body));
					}
				} else if (resource === 'manifest') {
					const shipmentIds = toIdList(this.getNodeParameter('shipmentIds', i));
					if (shipmentIds.length === 0) {
						throw new NodeOperationError(this.getNode(), 'Add at least one shipment ID', {
							itemIndex: i,
						});
					}
					const key = `n8n-manifest-${fingerprint([...shipmentIds].sort().join(','))}`;
					const data = await envialaApiRequest.call(
						this,
						'POST',
						'/manifiestos',
						{ shipmentIds },
						undefined,
						{ 'Idempotency-Key': key },
					);
					pushJson(data);
				} else if (resource === 'wallet') {
					pushJson(await envialaApiRequest.call(this, 'GET', '/saldo'));
				}

				returnData.push(...results);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

async function createShipment(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const trim = (name: string) => String(this.getNodeParameter(name, i) ?? '').trim();
	const shipmentType = this.getNodeParameter('shipmentType', i) as string;
	const extra = this.getNodeParameter('additionalFields', i, {}) as IDataObject;

	const recipient: IDataObject = {
		name: trim('recipientName'),
		phone: trim('recipientPhone'),
		address: trim('recipientAddress'),
		city: trim('recipientCity'),
		department: trim('recipientDepartment'),
	};
	if (hasValue(extra.email)) recipient.email = String(extra.email).trim();
	if (hasValue(extra.zip)) recipient.zip = String(extra.zip).trim();

	const product: IDataObject = {
		description: trim('productDescription'),
		weight: this.getNodeParameter('weight', i) as number,
		declaredValue: Math.round(this.getNodeParameter('declaredValue', i) as number),
	};
	const dims = [extra.length, extra.width, extra.height].map((v) => Number(v ?? 0));
	const filled = dims.filter((v) => v > 0).length;
	if (filled === 3) {
		product.dimensions = { length: dims[0], width: dims[1], height: dims[2] };
	} else if (filled > 0) {
		throw new NodeOperationError(
			this.getNode(),
			'Package dimensions are incomplete: fill in length, width and height, or none of them',
			{ itemIndex: i },
		);
	}

	const body: IDataObject = {
		carrierSlug: trim('carrierSlug'),
		shipmentType,
		codAmount:
			shipmentType === 'COD' ? Math.round(this.getNodeParameter('codAmount', i) as number) : 0,
		recipient,
		product,
	};
	if (hasValue(extra.insuranceTier)) body.insuranceTier = extra.insuranceTier;
	if (hasValue(extra.externalId)) body.externalId = String(extra.externalId).trim();
	if (hasValue(extra.deliveryNotes)) body.deliveryNotes = String(extra.deliveryNotes).trim();
	if (hasValue(extra.utmSource)) body.utmSource = String(extra.utmSource).trim();
	if (hasValue(extra.utmCampaign)) body.utmCampaign = String(extra.utmCampaign).trim();

	const headers: IDataObject = {};
	if (body.externalId) {
		headers['Idempotency-Key'] = idempotencyKeyFor(String(body.externalId), body);
	}
	return envialaApiRequest.call(this, 'POST', '/envios', body, undefined, headers);
}

async function getManyShipments(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const returnAll = this.getNodeParameter('returnAll', i) as boolean;
	const limit = returnAll ? Infinity : (this.getNodeParameter('limit', i) as number);
	const filters = this.getNodeParameter('filters', i, {}) as IDataObject;

	const qs: IDataObject = {};
	for (const key of ['status', 'externalId', 'guia', 'search', 'dateFrom', 'dateTo']) {
		if (hasValue(filters[key])) qs[key] = String(filters[key]).trim();
	}

	const results: IDataObject[] = [];
	let cursor: string | null = null;
	do {
		const pageSize = Math.min(100, limit - results.length);
		const page: IDataObject = await envialaApiRequest.call(this, 'GET', '/envios', undefined, {
			...qs,
			limit: pageSize,
			...(cursor ? { cursor } : {}),
		});
		results.push(...((page.items ?? []) as IDataObject[]));
		cursor = (page.nextCursor as string | null) ?? null;
	} while (cursor && results.length < limit);

	return results.slice(0, limit === Infinity ? undefined : limit);
}

async function calculateQuote(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const shipmentType = this.getNodeParameter('shipmentType', i) as string;
	const extra = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
	const body: IDataObject = {
		destinationCity: String(this.getNodeParameter('destinationCity', i)).trim(),
		destinationDept: String(this.getNodeParameter('destinationDept', i)).trim(),
		weight: this.getNodeParameter('weight', i) as number,
		shipmentType,
		codAmount:
			shipmentType === 'COD' ? Math.round(this.getNodeParameter('codAmount', i) as number) : 0,
	};
	if (hasValue(extra.destinationAddress)) {
		body.destinationAddress = String(extra.destinationAddress).trim();
	}
	return envialaApiRequest.call(this, 'POST', '/cotizar', body);
}
