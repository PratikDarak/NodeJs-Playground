import { ProviderError } from '../../errors/provider-error.ts';
import { errorForStatus, readErrorBody, redact } from '../errors.ts';
import { asString } from '../values.ts';

export async function toHttpError(response: Response): Promise<ProviderError> {
	const { error, record } = await readErrorBody(response);
	const { status } = response;
	// OpenAI and most compatible servers send an object; some send a plain string.
	const message = redact(
		asString(record?.message) ?? asString(error) ?? `The provider request failed (HTTP ${status}).`,
	);
	const code = asString(record?.code) ?? asString(record?.type);
	const detail = `http=${status}${code ? ` code=${code}` : ''}`;

	if (status === 401 || status === 403) {
		return new ProviderError('auth', 'The gateway could not authenticate with the provider. Check OPENAI_API_KEY.', detail);
	}
	// "Payment required" is how some services report that credit or quota is used up.
	if (status === 402) return new ProviderError('rate_limit', message, detail);
	return errorForStatus(status, message, detail);
}
