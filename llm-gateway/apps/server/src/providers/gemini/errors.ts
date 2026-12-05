import { ProviderError } from '../../errors/provider-error.ts';
import { errorForStatus, readErrorBody, redact } from '../errors.ts';
import { asString } from '../values.ts';

export async function toHttpError(response: Response, continued: boolean): Promise<ProviderError> {
	const { text, record: upstream } = await readErrorBody(response);

	const { status } = response;
	const message = redact(asString(upstream?.message) ?? `Gemini API request failed (HTTP ${status}).`);
	const code = asString(upstream?.status) ?? asString(upstream?.code);
	const detail = `http=${status}${code ? ` code=${code}` : ''}`;
	const haystack = text.toLowerCase();

	// An unknown or expired interaction is reported as a plain "not found".
	if (continued && (status === 404 || (status === 400 && haystack.includes('previous_interaction_id')))) {
		return new ProviderError('session_expired', message, detail);
	}
	if (status === 401 || status === 403 || (status === 400 && /api[ _]key/.test(haystack))) {
		return new ProviderError('auth', 'The gateway could not authenticate with Gemini. Check GEMINI_API_KEY.', detail);
	}
	return errorForStatus(status, message, detail);
}
