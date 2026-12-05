import type { ProviderRequest, ProviderStreamEvent } from '../../types/types.ts';
import { postForEvents, type StreamTimeouts } from '../http.ts';
import type { ChatProvider } from '../provider.ts';
import { toHttpError } from './errors.ts';
import { toProviderEvents } from './events.ts';
import { toRequestBody, type RequestOptions } from './request.ts';

export type OpenAiCompatibleOptions = StreamTimeouts &
	RequestOptions & {
		baseUrl: string;
		/** Local servers usually need none. */
		apiKey?: string;
	};

/**
 * Any server that speaks OpenAI Chat Completions. It keeps no conversation, so
 * every turn carries the full history.
 */
export class OpenAiCompatibleProvider implements ChatProvider {
	readonly id = 'openai-compatible';
	readonly supportsContinuation = false;
	readonly endpoint: string;
	readonly #options: OpenAiCompatibleOptions;

	constructor(options: OpenAiCompatibleOptions) {
		this.#options = options;
		this.endpoint = new URL(options.baseUrl).host;
	}

	stream(request: ProviderRequest, signal: AbortSignal): AsyncGenerator<ProviderStreamEvent> {
		const { baseUrl, apiKey, requestTimeoutMs, streamIdleTimeoutMs } = this.#options;
		return toProviderEvents(
			postForEvents(
				{
					provider: 'The OpenAI-compatible provider',
					url: `${baseUrl}/chat/completions`,
					headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
					body: toRequestBody(request, this.#options),
					requestTimeoutMs,
					streamIdleTimeoutMs,
					toHttpError,
				},
				signal,
			),
		);
	}
}
