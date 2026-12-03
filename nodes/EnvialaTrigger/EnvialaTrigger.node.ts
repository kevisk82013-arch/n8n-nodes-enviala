import { createHmac, timingSafeEqual } from 'crypto';
import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import { envialaApiRequest, withTrackingUrl } from '../Enviala/GenericFunctions';

export const EVENTS = [
	{
		name: 'Advance Approved',
		value: 'adelanto.aprobado',
		description: 'A balance advance was approved',
	},
	{
		name: 'Advance Settled',
		value: 'adelanto.saldado',
		description: 'A balance advance was fully recovered',
	},
	{
		name: 'COD Settled',
		value: 'recaudo.liquidado',
		description: 'The cash collected on delivery was settled to your wallet',
	},
	{
		name: 'Delivery Issue',
		value: 'envio.novedad',
		description: 'A delivery issue (novedad) was opened, e.g. wrong address or recipient absent',
	},
	{
		name: 'Delivery Rescheduled',
		value: 'envio.reprogramado',
		description: 'A delivery issue was resolved by rescheduling the delivery',
	},
	{
		name: 'Shipment Created',
		value: 'envio.creado',
		description: 'A tracking number (guía) was generated',
	},
	{
		name: 'Shipment Delivered',
		value: 'envio.entregado',
		description: 'The package was delivered',
	},
	{
		name: 'Shipment in Transit',
		value: 'envio.en_camino',
		description: 'The package is in transit or out for delivery',
	},
	{
		name: 'Shipment Picked Up',
		value: 'envio.recogido',
		description: 'The carrier picked up the package',
	},
	{
		name: 'Shipment Returned',
		value: 'envio.devuelto',
		description: 'The package was returned to the sender',
	},
];

/**
 * Verifies `X-Enviala-Signature` = hex(HMAC-SHA256(secret, `${X-Enviala-Timestamp}.${rawBody}`)).
 * Returns 'valid' | 'invalid' | 'skipped' (no secret or no raw body to check against).
 */
export function verifySignature(
	secret: string | undefined,
	rawBody: string | undefined,
	signature: string | undefined,
	timestamp: string | undefined,
): 'valid' | 'invalid' | 'skipped' {
	if (!secret || rawBody === undefined) return 'skipped';
	if (!signature || !timestamp) return 'invalid';
	const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
	const a = Buffer.from(expected, 'hex');
	const b = Buffer.from(String(signature), 'hex');
	return a.length === b.length && timingSafeEqual(a, b) ? 'valid' : 'invalid';
}

const header = (headers: IDataObject, name: string): string | undefined => {
	const v = headers[name.toLowerCase()];
	return Array.isArray(v) ? String(v[0]) : v === undefined ? undefined : String(v);
};

export class EnvialaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'envíala Trigger',
		name: 'envialaTrigger',
		icon: { light: 'file:../../icons/enviala.svg', dark: 'file:../../icons/enviala.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when a shipment, delivery issue or payment event happens in envíala',
		defaults: {
			name: 'envíala Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'envialaApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					'envíala only delivers events to public HTTPS URLs. A key starting with env_test_ only receives sandbox events.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['envio.entregado'],
				options: EVENTS,
				description: 'The events that start the workflow',
			},
			{
				displayName: 'Include Shipment Details',
				name: 'includeShipment',
				type: 'boolean',
				default: true,
				description:
					'Whether to fetch the full shipment (recipient, amounts, address) and add it to the output. Event payloads only include IDs and status.',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const webhookUrl = this.getNodeWebhookUrl('default');
				const data = await envialaApiRequest.call(this, 'GET', '/webhooks');
				const items = (Array.isArray(data.items) ? data.items : []) as IDataObject[];
				const events = [...(this.getNodeParameter('events') as string[])].sort().join(',');
				for (const item of items) {
					if (item.url !== webhookUrl) continue;
					const sameEvents =
						[...((item.events ?? []) as string[])].sort().join(',') === events;
					if (item.id === staticData.webhookId && sameEvents && staticData.secret) {
						return true;
					}
					// Same URL but different events (or the secret was lost): replace it.
					await envialaApiRequest.call(this, 'DELETE', `/webhooks/${encodeURIComponent(String(item.id))}`);
				}
				delete staticData.webhookId;
				delete staticData.secret;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events') as string[];
				const data = await envialaApiRequest.call(this, 'POST', '/webhooks', {
					url: webhookUrl,
					events,
				});
				if (!data.id) return false;
				const staticData = this.getWorkflowStaticData('node');
				staticData.webhookId = data.id as string;
				staticData.secret = data.secret as string;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (staticData.webhookId) {
					try {
						await envialaApiRequest.call(
							this,
							'DELETE',
							`/webhooks/${encodeURIComponent(String(staticData.webhookId))}`,
						);
					} catch (error) {
						const code = (error as { httpCode?: string }).httpCode;
						if (code !== '404') return false;
					}
				}
				delete staticData.webhookId;
				delete staticData.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const headers = this.getHeaderData() as IDataObject;
		const body = this.getBodyData();
		const staticData = this.getWorkflowStaticData('node');

		const rawBody = req.rawBody ? req.rawBody.toString('utf8') : undefined;
		const check = verifySignature(
			staticData.secret as string | undefined,
			rawBody,
			header(headers, 'x-enviala-signature'),
			header(headers, 'x-enviala-timestamp'),
		);
		if (check === 'invalid') {
			const res = this.getResponseObject();
			res.status(401).json({ error: 'invalid signature' });
			return { noWebhookResponse: true };
		}

		const events = this.getNodeParameter('events') as string[];
		if (body.event && !events.includes(String(body.event))) {
			return { workflowData: [] };
		}

		const output: IDataObject = { ...body };
		const isShipmentEvent = String(body.event ?? '').startsWith('envio.');
		const shipmentId = (isShipmentEvent ? body.id : body.shipmentId) as string | undefined;
		if (shipmentId && (this.getNodeParameter('includeShipment') as boolean)) {
			try {
				output.shipment = withTrackingUrl(
					await envialaApiRequest.call(this, 'GET', `/envios/${encodeURIComponent(shipmentId)}`),
				);
			} catch {
				// Best effort: without the shipments:read scope the event is delivered as is.
				output.shipment = null;
			}
		}

		return { workflowData: [this.helpers.returnJsonArray([output])] };
	}
}
