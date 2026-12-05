import { GatewayError } from './gateway-error.ts';

export type ProviderErrorKind =
	| 'auth'
	| 'rate_limit'
	| 'invalid_request'
	| 'session_expired'
	| 'timeout'
	| 'upstream';

const responses: Record<ProviderErrorKind, { status: number; type: string; metricType: string }> = {
	// A rejected provider key is a gateway fault, so it must not look like a client 401/403.
	auth: { status: 502, type: 'upstream_auth_error', metricType: 'upstream_auth' },
	rate_limit: { status: 429, type: 'rate_limit_error', metricType: 'rate_limit' },
	invalid_request: { status: 400, type: 'invalid_request_error', metricType: 'upstream_invalid_request' },
	session_expired: { status: 502, type: 'session_expired', metricType: 'expired_session' },
	timeout: { status: 504, type: 'upstream_error', metricType: 'timeout' },
	upstream: { status: 502, type: 'upstream_error', metricType: 'upstream' },
};

/** Provider-neutral failure. Every adapter translates its native errors into this. */
export class ProviderError extends GatewayError {
	readonly kind: ProviderErrorKind;

	constructor(kind: ProviderErrorKind, message: string, detail?: string, status?: number) {
		const response = responses[kind];
		super(status ?? response.status, message, {
			type: response.type,
			metricType: response.metricType,
			...(detail ? { detail } : {}),
		});
		this.name = 'ProviderError';
		this.kind = kind;
	}
}
