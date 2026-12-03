import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export const BASE_URL = 'https://api.enviala.co/api/v1';
export const TRACKING_PAGE = 'https://www.enviala.co/rastreo/';
export const CREDENTIAL_NAME = 'envialaApi';

type Context = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions | IWebhookFunctions;

interface EnvialaError {
	code?: string;
	message?: string;
	details?: unknown;
}

interface FullResponse {
	body: unknown;
	headers: IDataObject;
	statusCode: number;
}

const FIELD_LABELS: Record<string, string> = {
	carrierSlug: 'Carrier',
	shipmentType: 'Payment Type',
	insuranceTier: 'Insurance',
	codAmount: 'Amount to Collect',
	externalId: 'Order Number',
	deliveryNotes: 'Delivery Notes',
	'recipient.name': 'Recipient Name',
	'recipient.phone': 'Recipient Phone',
	'recipient.address': 'Recipient Address',
	'recipient.city': 'City',
	'recipient.department': 'Department',
	'recipient.email': 'Recipient Email',
	'recipient.zip': 'Postal Code',
	'product.description': 'Product Description',
	'product.weight': 'Weight (Kg)',
	'product.declaredValue': 'Declared Value',
	'product.dimensions.length': 'Length (Cm)',
	'product.dimensions.width': 'Width (Cm)',
	'product.dimensions.height': 'Height (Cm)',
	destinationCity: 'City',
	destinationDept: 'Department',
	destinationAddress: 'Address',
	weight: 'Weight (Kg)',
};

/** Turns `details.issues` of a 422 into «Field: message; Field: message». */
export function formatIssues(details: unknown): string {
	if (Array.isArray(details)) {
		return details
			.filter((d) => d && typeof d === 'object' && Array.isArray((d as IDataObject).issues))
			.map((d) => `#${(d as IDataObject).index}: ${formatIssues(d)}`)
			.join(' | ');
	}
	const issues =
		details && typeof details === 'object' && Array.isArray((details as IDataObject).issues)
			? ((details as IDataObject).issues as IDataObject[])
			: [];
	return issues
		.map((i) => `${FIELD_LABELS[String(i.path)] ?? String(i.path)}: ${String(i.message)}`)
		.join('; ');
}

/** English explanation for the user + the original envíala message (Spanish) as detail. */
export function describeError(status: number, error: EnvialaError): string {
	const { code } = error;
	switch (code) {
		case 'validation_error': {
			const issues = formatIssues(error.details);
			return issues ? `Some fields are invalid. ${issues}` : 'The request has invalid data';
		}
		case 'invalid_body':
			return 'The request body is not valid JSON';
		case 'forbidden_scope':
			return 'Your envíala API key is missing a required permission (scope). Create a key with the needed scopes in envíala → Settings → Developers';
		case 'test_mode_only':
			return 'This operation only works with a test-mode key (env_test_)';
		case 'not_found':
			return 'The record was not found in your envíala account (or it belongs to the other mode: live vs. test)';
		case 'conflict':
			return "The shipment's current status does not allow this action";
		case 'idempotency_key_reuse':
			return 'A shipment with this order number was already sent with different data. Use a new order number or check the existing shipment';
		case 'idempotency_in_progress':
			return 'A shipment with this order number is still being processed. Try again in a few seconds';
		case 'insufficient_balance':
			return 'Your envíala wallet does not have enough balance for this prepaid shipment. Top up your wallet or use cash on delivery';
		case 'carrier_rejected':
			return 'The carrier rejected the shipment data';
		case 'carrier_unavailable':
			return 'The carrier did not respond. Try again in a few minutes';
		case 'sandbox_limit':
			return 'Your test-mode account reached the limit of test shipments';
		default:
			break;
	}
	if (status === 401) {
		return 'Your envíala API key is invalid, revoked, or the account is inactive';
	}
	if (status === 429) {
		return 'envíala rate limit reached (120 requests per minute per key). Try again in a minute';
	}
	if (status >= 500) {
		return `envíala is temporarily unavailable (HTTP ${status}). Try again later`;
	}
	return `envíala returned an error (HTTP ${status}${code ? `, ${code}` : ''})`;
}

function isEnvelope(body: unknown): body is IDataObject {
	return !!body && typeof body === 'object' && !Array.isArray(body) && 'success' in body;
}

/** Calls the envíala API v1 and returns `data` from the `{success, data}` envelope. */
export async function envialaApiRequest(
	this: Context,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: IDataObject,
	qs?: IDataObject,
	headers?: IDataObject,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE_URL}${endpoint}`,
		headers: { Accept: 'application/json', ...(headers ?? {}) },
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};
	if (body !== undefined) options.body = body;
	if (qs && Object.keys(qs).length) options.qs = qs;

	const response = (await this.helpers.httpRequestWithAuthentication.call(
		this,
		CREDENTIAL_NAME,
		options,
	)) as FullResponse;

	return unwrap.call(this, response);
}

export function unwrap(this: Context, response: FullResponse): IDataObject {
	const { statusCode, body } = response;
	if (statusCode >= 200 && statusCode < 300) {
		if (isEnvelope(body) && body.success === true && 'data' in body) {
			return (body.data ?? {}) as IDataObject;
		}
		return (body ?? {}) as IDataObject;
	}
	const error: EnvialaError =
		isEnvelope(body) && body.error && typeof body.error === 'object'
			? (body.error as EnvialaError)
			: {};
	const message = describeError(statusCode, error);
	throw new NodeApiError(this.getNode(), (body ?? {}) as JsonObject, {
		message,
		description: error.message ? `envíala: ${error.message}` : undefined,
		httpCode: String(statusCode),
	});
}

/** Downloads a binary file (label PDF) and returns the buffer plus response headers. */
export async function envialaApiDownload(
	this: IExecuteFunctions,
	endpoint: string,
	qs?: IDataObject,
): Promise<{ data: Buffer; headers: IDataObject }> {
	const response = (await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL_NAME, {
		method: 'GET',
		url: `${BASE_URL}${endpoint}`,
		qs,
		encoding: 'arraybuffer',
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		json: false,
	})) as FullResponse;

	if (response.statusCode < 200 || response.statusCode >= 300) {
		let parsed: unknown = {};
		try {
			parsed = JSON.parse(Buffer.from(response.body as ArrayBuffer).toString('utf8'));
		} catch {
			parsed = {};
		}
		unwrap.call(this, { ...response, body: parsed });
	}
	return { data: Buffer.from(response.body as ArrayBuffer), headers: response.headers };
}

/** Adds the public tracking page URL to a shipment DTO. */
export function withTrackingUrl(shipment: IDataObject): IDataObject {
	const tracking = shipment.trackingNumber;
	return {
		...shipment,
		trackingUrl:
			typeof tracking === 'string' && tracking
				? `${TRACKING_PAGE}${encodeURIComponent(tracking)}`
				: null,
	};
}

export function hasValue(v: unknown): boolean {
	return v !== undefined && v !== null && String(v).trim() !== '';
}
