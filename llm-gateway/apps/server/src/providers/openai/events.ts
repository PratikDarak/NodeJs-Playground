import { randomUUID } from 'node:crypto';
import { ProviderError } from '../../errors/provider-error.ts';
import type { FinishReason, ProviderStreamEvent, ProviderUsage, ToolCall } from '../../types/types.ts';
import { redact } from '../errors.ts';
import type { SseMessage } from '../sse.ts';
import { asRecord, asString, isRecord, type JsonRecord } from '../values.ts';

/** A tool call being assembled from fragments. */
type PartialCall = { index: unknown; id: string | undefined; name: string | undefined; args: string };

function readUsage(value: unknown): ProviderUsage | undefined {
	if (!isRecord(value)) return undefined;
	const result: ProviderUsage = {};
	const cached = asRecord(value.prompt_tokens_details)?.cached_tokens;
	if (typeof value.prompt_tokens === 'number') result.inputTokens = value.prompt_tokens;
	if (typeof cached === 'number') result.cachedTokens = cached;
	if (typeof value.completion_tokens === 'number') result.outputTokens = value.completion_tokens;
	// Already included in completion_tokens.
	const reasoning = asRecord(value.completion_tokens_details)?.reasoning_tokens;
	if (typeof reasoning === 'number') result.thoughtTokens = reasoning;
	if (typeof value.total_tokens === 'number') result.totalTokens = value.total_tokens;
	return Object.keys(result).length ? result : undefined;
}

/**
 * Adds one streamed fragment. Fragments normally carry an index; for servers that
 * omit it, a new ID starts a new call and anything else extends the latest one.
 */
function addFragment(calls: PartialCall[], fragment: JsonRecord): void {
	const id = asString(fragment.id);
	const latest = calls.at(-1);
	let call =
		fragment.index !== undefined
			? calls.find((item) => item.index === fragment.index)
			: !id || id === latest?.id
				? latest
				: undefined;
	// Some servers reuse one index for several complete calls.
	if (!call || (id && call.id && id !== call.id)) {
		call = { index: fragment.index, id: undefined, name: undefined, args: '' };
		calls.push(call);
	}

	const fn = asRecord(fragment.function);
	call.id ??= id;
	call.name ??= asString(fn?.name);
	if (typeof fn?.arguments === 'string') call.args += fn.arguments;
	else if (isRecord(fn?.arguments)) call.args += JSON.stringify(fn.arguments);
}

/** Returns undefined when the arguments were cut off or are otherwise unusable. */
function toToolCall({ id, name, args }: PartialCall): ToolCall | undefined {
	if (!name) return undefined;
	const json = args.trim() ? args : '{}';
	try {
		// A few servers send no call ID, which the client needs to pair the result.
		return isRecord(JSON.parse(json)) ? { id: id ?? `call_${randomUUID()}`, name, arguments: json } : undefined;
	} catch {
		return undefined;
	}
}

function failure(error: unknown): ProviderError {
	const record = asRecord(error);
	const message = asString(record?.message) ?? asString(error) ?? 'The provider reported an error while streaming.';
	const code = asString(record?.code) ?? asString(record?.type);
	const kind = code === '429' || code === 'rate_limit_exceeded' ? 'rate_limit' : 'upstream';
	return new ProviderError(kind, redact(message), `event=error${code ? ` code=${code}` : ''}`);
}

/** Interprets a Chat Completions event stream. */
export async function* toProviderEvents(messages: AsyncIterable<SseMessage>): AsyncGenerator<ProviderStreamEvent> {
	const partial: PartialCall[] = [];
	let usage: ProviderUsage | undefined;
	let finish: string | undefined;

	for await (const message of messages) {
		if (message.data === '[DONE]') break;

		let payload: JsonRecord;
		try {
			const parsed: unknown = JSON.parse(message.data);
			if (!isRecord(parsed)) continue;
			payload = parsed;
		} catch {
			continue;
		}

		if (payload.error !== undefined && payload.error !== null) throw failure(payload.error);
		// Usage arrives in a last chunk that has no choices.
		usage = readUsage(payload.usage) ?? usage;

		const choice = asRecord(Array.isArray(payload.choices) ? payload.choices[0] : undefined);
		if (!choice) continue;
		const delta = asRecord(choice.delta);
		if (typeof delta?.content === 'string' && delta.content) yield { type: 'text', text: delta.content };
		if (Array.isArray(delta?.tool_calls)) {
			for (const fragment of delta.tool_calls) if (isRecord(fragment)) addFragment(partial, fragment);
		}
		finish = asString(choice.finish_reason) ?? finish;
	}

	if (!finish) {
		throw new ProviderError('upstream', 'The provider stream ended before the reply completed.', 'stream=truncated');
	}
	if (finish === 'error' || finish === 'content_filter') {
		throw new ProviderError('upstream', `The provider ended the reply with: ${finish}.`, `finish_reason=${finish}`);
	}

	const truncated = finish === 'length';
	const calls = partial.map(toToolCall);
	if (calls.includes(undefined) && !truncated) {
		throw new ProviderError('upstream', 'The provider returned a malformed function call.', 'function_call=malformed');
	}
	const complete = calls.filter((call) => call !== undefined);
	// Calls are released only now, when their arguments are known to be whole.
	for (const call of complete) yield { type: 'tool_call', call };

	// Some servers report "stop" for a reply that calls tools, so the calls decide.
	const finishReason: FinishReason = complete.length > 0 ? 'tool_calls' : truncated ? 'length' : 'stop';
	yield { type: 'completed', finishReason, ...(usage ? { usage } : {}) };
}
