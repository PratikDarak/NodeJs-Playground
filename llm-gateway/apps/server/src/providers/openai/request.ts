import type { ChatMessage, ProviderRequest, ToolChoice, ToolDefinition } from '../../types/types.ts';
import type { JsonRecord } from '../values.ts';

/** Servers disagree on the name of the output limit; OpenAI's newer models need the longer one. */
export const maxTokensFields = ['max_tokens', 'max_completion_tokens'] as const;
export type MaxTokensField = (typeof maxTokensFields)[number];

function toMessage(message: ChatMessage): JsonRecord {
	switch (message.role) {
		case 'user':
			return { role: 'user', content: message.content };
		case 'tool':
			return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
		case 'assistant':
			return {
				role: 'assistant',
				content: message.content || null,
				...(message.toolCalls.length
					? {
							tool_calls: message.toolCalls.map((call) => ({
								id: call.id,
								type: 'function',
								function: { name: call.name, arguments: call.arguments },
							})),
						}
					: {}),
			};
	}
}

const toTool = (tool: ToolDefinition): JsonRecord => ({ type: 'function', function: tool });

const toToolChoice = (choice: ToolChoice): unknown =>
	typeof choice === 'object' ? { type: 'function', function: { name: choice.name } } : choice;

export type RequestOptions = {
	maxTokensField: MaxTokensField;
	/** Lower limit for servers or models that reject the gateway's own. */
	maxOutputTokens?: number;
};

export function toRequestBody(request: ProviderRequest, options: RequestOptions): JsonRecord {
	const system = request.systemInstruction ? [{ role: 'system', content: request.systemInstruction }] : [];

	return {
		model: request.model,
		messages: [...system, ...request.messages.map(toMessage)],
		stream: true,
		// Without this, a streamed reply carries no token usage.
		stream_options: { include_usage: true },
		[options.maxTokensField]: Math.min(request.maxOutputTokens, options.maxOutputTokens ?? Infinity),
		...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
		...(request.tools.length ? { tools: request.tools.map(toTool) } : {}),
		...(request.toolChoice && request.tools.length ? { tool_choice: toToolChoice(request.toolChoice) } : {}),
	};
}
