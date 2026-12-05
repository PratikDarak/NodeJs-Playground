import type { ReadableStreamReadResult } from 'node:stream/web';
import { ProviderError } from '../errors/provider-error.ts';
import { readSse, type SseMessage } from './sse.ts';
import { asRecord, asString } from './values.ts';

export type StreamTimeouts = {
	/** Limit for the whole request. */
	requestTimeoutMs: number;
	/** Limit for silence between two chunks. */
	streamIdleTimeoutMs: number;
};

export type SseRequest = StreamTimeouts & {
	/** Provider name used in error messages. */
	provider: string;
	url: string;
	headers: Record<string, string>;
	body: unknown;
	toHttpError(response: Response): Promise<ProviderError>;
};

/**
 * Sends one streaming request and yields its server-sent events. Timeouts, client
 * cancellation and network failures are handled here, the same way for every provider.
 */
export async function* postForEvents(request: SseRequest, signal: AbortSignal): AsyncGenerator<SseMessage> {
	const { provider } = request;
	const abort = new AbortController();
	const deadline = AbortSignal.timeout(request.requestTimeoutMs);

	try {
		const response = await fetch(request.url, {
			method: 'POST',
			headers: { ...request.headers, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
			body: JSON.stringify(request.body),
			signal: AbortSignal.any([signal, deadline, abort.signal]),
		});

		if (!response.ok) throw await request.toHttpError(response);
		if (!response.body) {
			throw new ProviderError('upstream', `${provider} returned an empty streaming response.`, 'body=empty');
		}

		yield* readSse(readChunks(response.body, abort, request));
	} catch (error) {
		if (error instanceof ProviderError || signal.aborted) throw error;
		if (deadline.aborted) {
			throw new ProviderError(
				'timeout',
				`${provider} request timed out after ${request.requestTimeoutMs} ms.`,
				'timeout=request',
			);
		}
		const code = asString(asRecord(asRecord(error)?.cause)?.code);
		throw new ProviderError('upstream', `The gateway could not reach ${provider}.`, code ? `network=${code}` : 'network');
	}
}

async function* readChunks(
	body: ReadableStream<Uint8Array>,
	abort: AbortController,
	request: SseRequest,
): AsyncGenerator<Uint8Array> {
	const reader = body.getReader();
	let ended = false;
	try {
		while (true) {
			const { value, done } = await readWithIdleTimeout(reader, request);
			if (done) {
				ended = true;
				return;
			}
			yield value;
		}
	} finally {
		if (!ended) {
			abort.abort();
			await reader.cancel().catch(() => undefined);
		}
		reader.releaseLock();
	}
}

function readWithIdleTimeout(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	{ provider, streamIdleTimeoutMs: limit }: SseRequest,
): Promise<ReadableStreamReadResult<Uint8Array>> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const idle = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => {
			reject(new ProviderError('timeout', `${provider} stream was idle for ${limit} ms.`, 'timeout=idle'));
		}, limit);
	});
	return Promise.race([reader.read(), idle]).finally(() => clearTimeout(timer));
}
