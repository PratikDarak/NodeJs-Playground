import type { RequestHandler } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { GatewayError } from '../errors/gateway-error.ts';

export function authenticateGateway(apiKey: string): RequestHandler {
	const expected = Buffer.from(apiKey);

	return (req, _res, next) => {
		const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') ?? '');
		const provided = Buffer.from(match?.[1] ?? '');
		const valid = provided.length === expected.length && timingSafeEqual(provided, expected);

		next(valid ? undefined : new GatewayError(401, 'Invalid gateway API key.', { type: 'authentication_error' }));
	};
}
