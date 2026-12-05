import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import type { GatewayError } from '../errors/gateway-error.ts';
import type { CompletedEvent, ProviderUsage, ToolCall } from '../types/types.ts';

type JsonRecord = Record<string, unknown>;

function toOpenAiUsage(usage: ProviderUsage | undefined): JsonRecord | undefined {
	if (!usage) return undefined;
	const result: JsonRecord = {};
	if (usage.inputTokens !== undefined) result.prompt_tokens = usage.inputTokens;
	if (usage.outputTokens !== undefined) result.completion_tokens = usage.outputTokens;
	if (usage.totalTokens !== undefined) result.total_tokens = usage.totalTokens;
	if (usage.cachedTokens !== undefined) result.prompt_tokens_details = { cached_tokens: usage.cachedTokens };
	if (usage.thoughtTokens !== undefined) result.completion_tokens_details = { reasoning_tokens: usage.thoughtTokens };
	return Object.keys(result).length ? result : undefined;
}

function toOpenAiToolCall(call: ToolCall): JsonRecord {
	return { id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments } };
}

export type CompletionWriter = {
	text(text: string): void;
	toolCall(call: ToolCall): void;
	finish(event: CompletedEvent): void;
};

/**
 * Writes one completion as SSE or JSON. Nothing is sent before the first provider
 * event, so earlier failures still reach the client with a real HTTP status.
 */
export function createCompletionWriter(res: Response, model: string, stream: boolean): CompletionWriter {
	const id = `chatcmpl-${randomUUID()}`;
	const created = Math.floor(Date.now() / 1000);
	const toolCalls: ToolCall[] = [];
	let output = '';

	const send = (payload: JsonRecord): void => {
		res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model, ...payload })}\n\n`);
	};
	const sendDelta = (delta: JsonRecord, finishReason: string | null = null): void => {
		send({ choices: [{ index: 0, delta, finish_reason: finishReason }] });
	};
	const open = (): void => {
		if (res.headersSent) return;
		res.status(200);
		res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
		res.setHeader('Cache-Control', 'no-cache, no-transform');
		res.setHeader('Connection', 'keep-alive');
		res.flushHeaders();
		sendDelta({ role: 'assistant' });
	};

	return {
		text(text) {
			if (!stream) {
				output += text;
				return;
			}
			open();
			sendDelta({ content: text });
		},
		toolCall(call) {
			toolCalls.push(call);
			if (!stream) return;
			open();
			sendDelta({ tool_calls: [{ index: toolCalls.length - 1, ...toOpenAiToolCall(call) }] });
		},
		finish(event) {
			const usage = toOpenAiUsage(event.usage);
			if (!stream) {
				const message = {
					role: 'assistant',
					content: output || (toolCalls.length ? null : ''),
					...(toolCalls.length ? { tool_calls: toolCalls.map(toOpenAiToolCall) } : {}),
				};
				res.status(200).json({
					id,
					object: 'chat.completion',
					created,
					model,
					choices: [{ index: 0, message, finish_reason: event.finishReason }],
					...(usage ? { usage } : {}),
				});
				return;
			}
			open();
			sendDelta({}, event.finishReason);
			if (usage) send({ choices: [], usage });
			res.end('data: [DONE]\n\n');
		},
	};
}

export function sendOpenAiError(res: Response, error: GatewayError): void {
	if (res.destroyed || res.writableEnded) return;
	const body = { error: { message: error.message, type: error.type } };
	if (res.headersSent) {
		res.write(`data: ${JSON.stringify(body)}\n\n`);
		res.end('data: [DONE]\n\n');
		return;
	}
	res.status(error.status).json(body);
}
