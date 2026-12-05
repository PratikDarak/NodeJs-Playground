import { UnauthorizedError } from './api.ts';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export type ReplyStats = {
	model: string;
	sessionMode?: string;
	sessionReason?: string;
	finishReason?: string;
	firstTokenMs?: number;
	durationMs: number;
	inputTokens?: number;
	cachedTokens?: number;
	outputTokens?: number;
};

export type ChatOptions = {
	apiKey: string;
	model: string;
	messages: ChatMessage[];
	/** Lets a provider that keeps history continue the conversation. Omit for one-off prompts. */
	sessionId?: string;
	signal: AbortSignal;
	onText(text: string): void;
};

type Chunk = {
	error?: { message?: string };
	choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
	usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
};

async function* readData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	while (true) {
		const { value, done } = await reader.read();
		if (done) return;
		buffer += decoder.decode(value, { stream: true });
		const frames = buffer.split('\n\n');
		buffer = frames.pop() ?? '';
		for (const frame of frames) {
			if (frame.startsWith('data: ')) yield frame.slice(6);
		}
	}
}

/** Sends one streaming completion through the gateway, as any OpenAI-compatible client would. */
export async function streamChat({ apiKey, model, messages, sessionId, signal, onText }: ChatOptions): Promise<ReplyStats> {
	const startedAt = performance.now();
	const response = await fetch('/v1/chat/completions', {
		method: 'POST',
		headers: {
			authorization: `Bearer ${apiKey}`,
			'content-type': 'application/json',
			...(sessionId ? { 'x-session-id': sessionId } : { 'x-opencode-request-kind': 'generate' }),
		},
		body: JSON.stringify({ model, messages, stream: true }),
		signal,
	});
	if (response.status === 401) throw new UnauthorizedError('The gateway rejected this key.');
	if (!response.ok || !response.body) {
		const body = (await response.json().catch(() => undefined)) as Chunk | undefined;
		throw new Error(body?.error?.message ?? `The request failed (HTTP ${response.status}).`);
	}

	const stats: ReplyStats = { model, durationMs: 0 };
	const mode = response.headers.get('x-gateway-session-mode');
	const reason = response.headers.get('x-gateway-session-reason');
	if (mode) stats.sessionMode = mode;
	if (reason) stats.sessionReason = reason;

	for await (const data of readData(response.body)) {
		if (data === '[DONE]') break;
		const chunk = JSON.parse(data) as Chunk;
		if (chunk.error) throw new Error(chunk.error.message ?? 'The provider failed while replying.');

		const choice = chunk.choices?.[0];
		if (choice?.delta?.content) {
			stats.firstTokenMs ??= performance.now() - startedAt;
			onText(choice.delta.content);
		}
		if (choice?.finish_reason) stats.finishReason = choice.finish_reason;
		if (chunk.usage) {
			const { prompt_tokens, completion_tokens, prompt_tokens_details } = chunk.usage;
			if (prompt_tokens !== undefined) stats.inputTokens = prompt_tokens;
			if (completion_tokens !== undefined) stats.outputTokens = completion_tokens;
			if (prompt_tokens_details?.cached_tokens !== undefined) stats.cachedTokens = prompt_tokens_details.cached_tokens;
		}
	}
	if (!stats.finishReason) throw new Error('The reply ended before it completed.');

	stats.durationMs = performance.now() - startedAt;
	return stats;
}
