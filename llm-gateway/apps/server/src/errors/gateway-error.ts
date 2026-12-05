export type GatewayErrorOptions = {
	/** `type` field of the OpenAI-style error returned to the client. */
	type?: string;
	/** Classification stored in metrics. */
	metricType?: string;
	/** Short diagnostic stored in metrics. Must never contain prompts or credentials. */
	detail?: string;
};

export class GatewayError extends Error {
	readonly status: number;
	readonly type: string;
	readonly metricType: string;
	readonly detail: string | undefined;

	constructor(status: number, message: string, options: GatewayErrorOptions = {}) {
		super(message);
		this.name = 'GatewayError';
		this.status = status;
		this.type = options.type ?? 'gateway_error';
		this.metricType = options.metricType ?? this.type;
		this.detail = options.detail;
	}
}

export const invalidRequest = (message: string): GatewayError =>
	new GatewayError(400, message, { type: 'invalid_request_error' });

export const inputTooLarge = (message: string): GatewayError =>
	new GatewayError(413, message, { type: 'input_too_large' });

export const clientCancelled = (): GatewayError =>
	new GatewayError(499, 'The client cancelled this request.', {
		type: 'request_cancelled',
		metricType: 'client_cancelled',
	});
