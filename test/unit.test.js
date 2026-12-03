// Pruebas de las piezas puras y del cliente HTTP (contra el build en dist/). Correr: npm run build && npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');

const { verifySignature, EVENTS } = require('../dist/nodes/EnvialaTrigger/EnvialaTrigger.node.js');
const {
	fingerprint,
	idempotencyKeyFor,
	toIdList,
	Enviala,
} = require('../dist/nodes/Enviala/Enviala.node.js');
const {
	describeError,
	formatIssues,
	envialaApiRequest,
	withTrackingUrl,
} = require('../dist/nodes/Enviala/GenericFunctions.js');

const sign = (secret, ts, body) => createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

test('firma válida, inválida, sin firma y sin secret', () => {
	const body = '{"event":"envio.entregado","id":"s1"}';
	const ts = '1764800000000';
	assert.equal(verifySignature('sec', body, sign('sec', ts, body), ts), 'valid');
	assert.equal(verifySignature('sec', body, sign('otro', ts, body), ts), 'invalid');
	assert.equal(verifySignature('sec', body + ' ', sign('sec', ts, body), ts), 'invalid');
	assert.equal(verifySignature('sec', body, undefined, ts), 'invalid');
	assert.equal(verifySignature('sec', body, 'zz', ts), 'invalid');
	assert.equal(verifySignature(undefined, body, 'x', ts), 'skipped');
	assert.equal(verifySignature('sec', undefined, 'x', ts), 'skipped');
});

test('los 10 eventos de la API están en el trigger', () => {
	const values = EVENTS.map((e) => e.value).sort();
	assert.deepEqual(values, [
		'adelanto.aprobado',
		'adelanto.saldado',
		'envio.creado',
		'envio.devuelto',
		'envio.en_camino',
		'envio.entregado',
		'envio.novedad',
		'envio.recogido',
		'envio.reprogramado',
		'recaudo.liquidado',
	]);
});

test('idempotency key: estable con mismos datos, cambia si cambian, ≤255 y sin caracteres raros', () => {
	const body = { a: 1, recipient: { name: 'Laura' } };
	const k1 = idempotencyKeyFor('PED #10/482', body);
	assert.equal(k1, idempotencyKeyFor('PED #10/482', { ...body }));
	assert.notEqual(k1, idempotencyKeyFor('PED #10/482', { ...body, a: 2 }));
	assert.match(k1, /^n8n-PED10482-[0-9a-f]{16}$/);
	assert.ok(idempotencyKeyFor('x'.repeat(500), body).length <= 255);
	assert.equal(fingerprint('abc'), fingerprint('abc'));
	assert.notEqual(fingerprint('abc'), fingerprint('abd'));
});

test('toIdList: coma, arreglo, espacios y duplicados', () => {
	assert.deepEqual(toIdList(' a, b ,a,, c'), ['a', 'b', 'c']);
	assert.deepEqual(toIdList(['x', ' y ', 'x']), ['x', 'y']);
	assert.deepEqual(toIdList(''), []);
	assert.deepEqual(toIdList(undefined), []);
});

test('errores: 422 con issues, lote, códigos conocidos y genéricos', () => {
	assert.equal(
		formatIssues({ issues: [{ path: 'recipient.phone', message: 'Debe ser un celular' }] }),
		'Recipient Phone: Debe ser un celular',
	);
	assert.equal(
		formatIssues([{ index: 2, issues: [{ path: 'codAmount', message: 'requerido' }] }]),
		'#2: Amount to Collect: requerido',
	);
	assert.match(
		describeError(422, { code: 'validation_error', details: { issues: [{ path: 'weight', message: 'máx 30' }] } }),
		/Weight \(Kg\): máx 30/,
	);
	assert.match(describeError(402, { code: 'insufficient_balance' }), /wallet/);
	assert.match(describeError(401, {}), /invalid, revoked/);
	assert.match(describeError(429, {}), /rate limit/);
	assert.match(describeError(503, {}), /temporarily unavailable/);
	assert.match(describeError(418, { code: 'raro' }), /HTTP 418, raro/);
});

test('withTrackingUrl', () => {
	assert.equal(withTrackingUrl({ trackingNumber: '960 1' }).trackingUrl, 'https://www.enviala.co/rastreo/960%201');
	assert.equal(withTrackingUrl({ trackingNumber: null }).trackingUrl, null);
});

/** `this` falso con httpRequestWithAuthentication que devuelve respuestas en cola. */
function fakeContext(responses, params = {}) {
	const calls = [];
	const ctx = {
		calls,
		getNode: () => ({ name: 'envíala', type: 'n8n-nodes-enviala.enviala', typeVersion: 1, parameters: {} }),
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async (cred, opts) => {
				calls.push({ cred, opts });
				const r = responses.shift();
				if (!r) throw new Error('sin respuesta en cola');
				return r;
			},
			prepareBinaryData: async (data, fileName, mimeType) => ({ data: data.toString('base64'), fileName, mimeType }),
		},
	};
	return ctx;
}

test('envialaApiRequest desenvuelve {success,data} y lanza NodeApiError con mensaje claro', async () => {
	const ok = fakeContext([{ statusCode: 200, headers: {}, body: { success: true, data: { id: 's1' } } }]);
	assert.deepEqual(await envialaApiRequest.call(ok, 'GET', '/envios/s1'), { id: 's1' });
	assert.equal(ok.calls[0].cred, 'envialaApi');
	assert.equal(ok.calls[0].opts.url, 'https://api.enviala.co/api/v1/envios/s1');

	const bad = fakeContext([
		{
			statusCode: 422,
			headers: {},
			body: {
				success: false,
				error: {
					code: 'validation_error',
					message: 'Datos inválidos',
					details: { issues: [{ path: 'recipient.city', message: 'Ciudad sin cobertura' }] },
				},
			},
		},
	]);
	await assert.rejects(envialaApiRequest.call(bad, 'POST', '/envios', {}), (err) => {
		assert.equal(err.name, 'NodeApiError');
		assert.match(err.message, /City: Ciudad sin cobertura/);
		assert.equal(err.description, 'envíala: Datos inválidos');
		assert.equal(err.httpCode, '422');
		return true;
	});
});

test('crear envío COD: body correcto e Idempotency-Key solo con número de pedido', async () => {
	const params = {
		resource: 'shipment',
		operation: 'create',
		carrierSlug: 'COORDINADORA',
		recipientName: ' Laura Gómez ',
		recipientPhone: '3104567890',
		recipientAddress: 'Calle 45 # 12-30',
		recipientCity: 'Medellín',
		recipientDepartment: 'Antioquia',
		productDescription: 'Tenis',
		weight: 1,
		declaredValue: 89900.4,
		shipmentType: 'COD',
		codAmount: 89900,
		additionalFields: { externalId: 'PED-1', insuranceTier: 'NONE', length: 10, width: 10, height: 5 },
	};
	const ctx = fakeContext(
		[{ statusCode: 201, headers: {}, body: { success: true, data: { id: 's1', trackingNumber: '96012' } } }],
		params,
	);
	const [out] = await new Enviala().execute.call(ctx);
	const { opts } = ctx.calls[0];
	assert.equal(opts.method, 'POST');
	assert.equal(opts.body.recipient.name, 'Laura Gómez');
	assert.equal(opts.body.product.declaredValue, 89900);
	assert.deepEqual(opts.body.product.dimensions, { length: 10, width: 10, height: 5 });
	assert.equal(opts.body.codAmount, 89900);
	assert.equal(opts.body.externalId, 'PED-1');
	assert.match(opts.headers['Idempotency-Key'], /^n8n-PED-1-/);
	assert.equal(out[0].json.trackingUrl, 'https://www.enviala.co/rastreo/96012');

	// Prepago sin número de pedido: codAmount 0 y sin Idempotency-Key.
	const ctx2 = fakeContext(
		[{ statusCode: 201, headers: {}, body: { success: true, data: { id: 's2' } } }],
		{ ...params, shipmentType: 'PREPAID', additionalFields: {} },
	);
	await new Enviala().execute.call(ctx2);
	assert.equal(ctx2.calls[0].opts.body.codAmount, 0);
	assert.equal(ctx2.calls[0].opts.headers['Idempotency-Key'], undefined);

	// Medidas incompletas → error antes de llamar a la API.
	const ctx3 = fakeContext([], { ...params, additionalFields: { length: 10 } });
	await assert.rejects(new Enviala().execute.call(ctx3), /dimensions are incomplete/);
	assert.equal(ctx3.calls.length, 0);
});

test('listar envíos pagina con cursor y respeta el límite', async () => {
	const page = (ids, next) => ({
		statusCode: 200,
		headers: {},
		body: { success: true, data: { items: ids.map((id) => ({ id })), nextCursor: next, total: 5 } },
	});
	const ctx = fakeContext([page(['a', 'b'], 'c1'), page(['c', 'd'], 'c2'), page(['e'], null)], {
		resource: 'shipment',
		operation: 'getAll',
		returnAll: true,
		filters: { status: 'DELIVERED', guia: ' 960 ' },
	});
	const [out] = await new Enviala().execute.call(ctx);
	assert.deepEqual(out.map((o) => o.json.id), ['a', 'b', 'c', 'd', 'e']);
	assert.equal(ctx.calls[0].opts.qs.status, 'DELIVERED');
	assert.equal(ctx.calls[0].opts.qs.guia, '960');
	assert.equal(ctx.calls[1].opts.qs.cursor, 'c1');

	const ctx2 = fakeContext([page(['a', 'b', 'c'], 'c1')], {
		resource: 'shipment',
		operation: 'getAll',
		returnAll: false,
		limit: 3,
		filters: {},
	});
	const [out2] = await new Enviala().execute.call(ctx2);
	assert.equal(out2.length, 3);
	assert.equal(ctx2.calls.length, 1);
	assert.equal(ctx2.calls[0].opts.qs.limit, 3);
});

test('cotizar: COD exige monto, ordena por precio y separa en items', async () => {
	const quoteResp = () => ({
		statusCode: 200,
		headers: {},
		body: {
			success: true,
			data: {
				quotes: [
					{ carrierSlug: 'ENVIA', total: 15900, isFastest: true },
					{ carrierSlug: 'COORDINADORA', total: 14500, isCheapest: true },
				],
				unavailable: [],
			},
		},
	});
	const base = {
		resource: 'quote',
		operation: 'calculate',
		destinationCity: 'Cali',
		destinationDept: 'Valle del Cauca',
		weight: 1,
		shipmentType: 'COD',
		codAmount: 50000,
		additionalFields: {},
		splitIntoItems: false,
	};
	const ctx = fakeContext([quoteResp()], base);
	const [out] = await new Enviala().execute.call(ctx);
	assert.equal(out[0].json.cheapestCarrier, 'COORDINADORA');
	assert.equal(out[0].json.fastestCarrier, 'ENVIA');
	assert.equal(out[0].json.quotes[0].carrierSlug, 'COORDINADORA');

	const ctx2 = fakeContext([quoteResp()], { ...base, splitIntoItems: true });
	const [out2] = await new Enviala().execute.call(ctx2);
	assert.equal(out2.length, 2);
});

test('resolver novedad manda action y nota', async () => {
	const ctx = fakeContext(
		[{ statusCode: 200, headers: {}, body: { success: true, data: { id: 'n1', status: 'RESOLVED' } } }],
		{ resource: 'deliveryIssue', operation: 'resolve', noveltyId: 'n1', resolution: 'REAGENDAR', note: ' mañana ' },
	);
	await new Enviala().execute.call(ctx);
	assert.equal(ctx.calls[0].opts.url, 'https://api.enviala.co/api/v1/novedades/n1/resolver');
	assert.deepEqual(ctx.calls[0].opts.body, { action: 'REAGENDAR', note: 'mañana' });
});
