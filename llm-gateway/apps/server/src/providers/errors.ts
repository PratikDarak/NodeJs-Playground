import { ProviderError } from '../errors/provider-error.ts';
import { asRecord, type JsonRecord } from './values.ts';

/** Strips anything that looks like a credential from text a provider sent back. */
export function redact(message: string): string {
	return message
		.replace(/(x-goog-api-key\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
		.replace(/(bearer\s+)[^\s,;"']+/gi, '$1[REDACTED]')
		.replace(/AIza[0-9A-Za-z_-]{20,}|\b(?:sk|gsk)[-_][0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
		.slice(0, 500);
}

/** Reads a failed response. `error` is the provider's error value when the body is JSON. */
export async function readErrorBody(response: Response): Promise<{ text: string; error: unknown; record?: JsonRecord }> {
	const text = await response.text().catch(() => '');
	let error: unknown;
	try {
		error = asRecord(JSON.parse(text))?.error;
	} catch {
		// Not JSON; callers fall back to the HTTP status.
	}
	const record = asRecord(error);
	return { text, error, ...(record ? { record } : {}) };
}

/** The meaning HTTP statuses share across providers. */
export function errorForStatus(status: number, message: string, detail: string): ProviderError {
	if (status === 429) return new ProviderError('rate_limit', message, detail);
	if (status === 408 || status === 504) return new ProviderError('timeout', message, detail);
	if (status === 400 || status === 413 || status === 422) {
		return new ProviderError('invalid_request', message, detail);
	}
	return new ProviderError('upstream', message, detail, status >= 500 ? status : undefined);
}
