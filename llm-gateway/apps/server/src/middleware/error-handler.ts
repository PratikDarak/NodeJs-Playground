import type { ErrorRequestHandler, RequestHandler } from 'express';
import { sendOpenAiError } from '../adapters/openai-response.ts';
import { clientCancelled, GatewayError, invalidRequest } from '../errors/gateway-error.ts';
import { trackerFor } from './metrics.ts';

function toGatewayError(error: unknown): GatewayError {
	if (error instanceof GatewayError) return error;

	// Errors raised by express.json() carry a `type` and an HTTP status.
	const { type, status } = (error ?? {}) as { type?: unknown; status?: unknown };
	if (type === 'entity.parse.failed') return invalidRequest('Request body is not valid JSON.');
	if (type === 'entity.too.large') {
		return new GatewayError(413, 'Request body is too large.', { type: 'input_too_large' });
	}
	if (typeof type === 'string' && typeof status === 'number' && status < 500) {
		return new GatewayError(status, 'The request body could not be read.', { type: 'invalid_request_error' });
	}

	// Only the error name is kept: messages of unexpected errors may quote request content.
	return new GatewayError(500, 'Internal gateway error.', {
		metricType: 'gateway',
		detail: error instanceof Error ? error.name : 'UnknownError',
	});
}

export const notFound: RequestHandler = (req, _res, next) => {
	next(new GatewayError(404, `No route for ${req.method} ${req.path}.`, { type: 'not_found' }));
};

export const handleErrors: ErrorRequestHandler = (error, _req, res, _next) => {
	const failure = res.destroyed ? clientCancelled() : toGatewayError(error);
	trackerFor(res)?.fail(failure);
	sendOpenAiError(res, failure);
};
