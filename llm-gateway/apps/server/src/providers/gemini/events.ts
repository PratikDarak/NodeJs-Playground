import { ProviderError } from '../../errors/provider-error.ts';
import type { FinishReason, ProviderStreamEvent, ProviderUsage, ToolCall } from '../../types/types.ts';
import type { SseMessage } from '../sse.ts';
import { redact } from '../errors.ts';
import { asRecord, asString, isRecord, type JsonRecord } from '../values.ts';

type OpenStep = { type: string; id: string | undefined; name: string | undefined; initial: unknown; args: string };

function readUsage(value: unknown): ProviderUsage | undefined {
	if (!isRecord(value)) return undefined;
	const result: ProviderUsage = {};
	if (typeof value.total_input_tokens === 'number') result.inputTokens = value.total_input_tokens;
	if (typeof value.total_cached_tokens === 'number') result.cachedTokens = value.total_cached_tokens;
	// Gemini counts thinking apart from the reply; both are generated, so output covers both.
	if (typeof value.total_thought_tokens === 'number') result.thoughtTokens = value.total_thought_tokens;
	if (typeof value.total_output_tokens === 'number') {
		result.outputTokens = value.total_output_tokens + (result.thoughtTokens ?? 0);
	}
	if (typeof value.total_tokens === 'number') result.totalTokens = value.total_tokens;
	return Object.keys(result).length ? result : undefined;
}

/** Returns undefined when the arguments were cut off or are otherwise unusable. */
function toToolCall(step: OpenStep): ToolCall | undefined {
	if (!step.id || !step.name) return undefined;
	const args = step.args || JSON.stringify(step.initial ?? {});
	try {
		return isRecord(JSON.parse(args)) ? { id: step.id, name: step.name, arguments: args } : undefined;
	} catch {
		return undefined;
	}
}

function failureOf(eventType: string, status: string | undefined, error: JsonRecord | undefined, continued: boolean) {
	const failed =
		eventType === 'error' ||
		error !== undefined ||
		eventType === 'interaction.failed' ||
		eventType === 'interaction.cancelled' ||
		status === 'failed' ||
		status === 'cancelled';
	if (!failed) return undefined;

	const code = asString(error?.code);
	const kind = code === 'gateway_timeout' ? 'timeout' : continued && code === 'not_found' ? 'session_expired' : 'upstream';
	return new ProviderError(
		kind,
		redact(asString(error?.message) ?? `Gemini interaction ended with status: ${status ?? eventType}`),
		`event=${eventType}${status ? ` status=${status}` : ''}${code ? ` code=${code}` : ''}`,
	);
}

/** Interprets the Interactions API event stream. */
export async function* toProviderEvents(
	messages: AsyncIterable<SseMessage>,
	{ persist, continued }: { persist: boolean; continued: boolean },
): AsyncGenerator<ProviderStreamEvent> {
	const steps = new Map<unknown, OpenStep>();
	let interactionId: string | undefined;
	let usage: ProviderUsage | undefined;
	let completed = false;
	let truncated = false;
	let emittedText = false;
	let toolCalls = 0;
	let droppedCalls = 0;

	for await (const message of messages) {
		if (message.data === '[DONE]') continue;

		let payload: JsonRecord;
		try {
			const parsed: unknown = JSON.parse(message.data);
			if (!isRecord(parsed)) continue;
			payload = parsed;
		} catch {
			continue;
		}

		const eventType = message.event ?? asString(payload.event_type) ?? asString(payload.type) ?? '';
		const interaction = asRecord(payload.interaction);
		const status = asString(payload.status) ?? asString(interaction?.status);

		interactionId = asString(interaction?.id) ?? asString(payload.interaction_id) ?? interactionId;
		usage = readUsage(interaction?.usage ?? payload.usage) ?? usage;

		const failure = failureOf(eventType, status, asRecord(payload.error) ?? asRecord(interaction?.error), continued);
		if (failure) throw failure;

		// "incomplete" means the output was cut short (token limit), not that the request failed.
		if (status === 'incomplete' || eventType === 'interaction.incomplete') truncated = true;

		if (eventType === 'step.start') {
			const step = asRecord(payload.step);
			steps.set(payload.index, {
				type: asString(step?.type) ?? '',
				id: asString(step?.id),
				name: asString(step?.name),
				initial: step?.arguments,
				args: '',
			});
		} else if (eventType === 'step.delta') {
			const step = steps.get(payload.index);
			const delta = asRecord(payload.delta);
			if (step?.type === 'model_output' && delta?.type === 'text' && typeof delta.text === 'string') {
				emittedText ||= delta.text.length > 0;
				yield { type: 'text', text: delta.text };
			} else if (step?.type === 'function_call' && delta?.type === 'arguments_delta') {
				if (typeof delta.arguments === 'string') step.args += delta.arguments;
			}
		} else if (eventType === 'step.stop') {
			const step = steps.get(payload.index);
			steps.delete(payload.index);
			if (step?.type !== 'function_call') continue;
			const call = toToolCall(step);
			if (call) {
				toolCalls += 1;
				yield { type: 'tool_call', call };
			} else {
				droppedCalls += 1;
			}
		} else if (eventType === 'interaction.completed') {
			if (status && !['completed', 'incomplete', 'requires_action'].includes(status)) {
				throw new ProviderError(
					'upstream',
					`Gemini interaction ended with status: ${status}`,
					`event=${eventType} status=${status}`,
				);
			}
			completed = true;
		}
	}

	if (!completed && !truncated) {
		throw new ProviderError('upstream', 'Gemini stream ended before the interaction completed.', 'stream=truncated');
	}
	droppedCalls += [...steps.values()].filter((step) => step.type === 'function_call').length;
	if (droppedCalls > 0 && !truncated) {
		throw new ProviderError('upstream', 'Gemini returned a malformed function call.', 'function_call=malformed');
	}
	if (persist && !truncated && !interactionId) {
		throw new ProviderError('upstream', 'Gemini completed the interaction without returning its ID.', 'id=missing');
	}

	const finishReason: FinishReason = toolCalls > 0 ? 'tool_calls' : truncated ? 'length' : 'stop';
	// Do not build on a turn the client cannot reproduce: one with a lost call, or with no visible output.
	const resumable = droppedCalls === 0 && (emittedText || toolCalls > 0 || !truncated);

	yield {
		type: 'completed',
		finishReason,
		...(persist && resumable && interactionId ? { continuationToken: interactionId } : {}),
		...(usage ? { usage } : {}),
	};
}
