import type { ProviderRequest, ProviderStreamEvent } from '../../types/types.ts';
import { postForEvents, type StreamTimeouts } from '../http.ts';
import type { ChatProvider } from '../provider.ts';
import { toHttpError } from './errors.ts';
import { toProviderEvents } from './events.ts';
import { toRequestBody } from './request.ts';

export type GeminiProviderOptions = StreamTimeouts & {
	baseUrl: string;
	apiKey: string;
};

export class GeminiProvider implements ChatProvider {
	readonly id = 'gemini';
	readonly supportsContinuation = true;
	readonly endpoint: string;
	readonly #options: GeminiProviderOptions;

	constructor(options: GeminiProviderOptions) {
		this.#options = options;
		this.endpoint = new URL(options.baseUrl).host;
	}

	stream(request: ProviderRequest, signal: AbortSignal): AsyncGenerator<ProviderStreamEvent> {
		const continued = request.continuationToken !== undefined;
		const events = postForEvents(
			{
				provider: 'Gemini',
				url: `${this.#options.baseUrl}/interactions`,
				headers: { 'x-goog-api-key': this.#options.apiKey },
				body: toRequestBody(request),
				requestTimeoutMs: this.#options.requestTimeoutMs,
				streamIdleTimeoutMs: this.#options.streamIdleTimeoutMs,
				toHttpError: (response) => toHttpError(response, continued),
			},
			signal,
		);
		return toProviderEvents(events, { persist: request.persist, continued });
	}
}
