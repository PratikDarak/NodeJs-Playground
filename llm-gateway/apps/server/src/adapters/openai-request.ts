import { GatewayError, invalidRequest } from '../errors/gateway-error.ts';
import type { ChatMessage, ChatRequest, ToolCall, ToolChoice, ToolDefinition } from '../types/types.ts';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unsupportedContent(message: string): GatewayError {
	return new GatewayError(400, message, { type: 'unsupported_content' });
}

function textFromContent(content: unknown, label: string): string {
	if (content === null || content === undefined) return '';
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) throw unsupportedContent(`${label} must be a string or an array of text parts.`);

	return content
		.map((part) => {
			if (isRecord(part) && (part.type === 'text' || part.type === 'input_text') && typeof part.text === 'string') {
				return part.text;
			}
			throw unsupportedContent(`${label} contains non-text content. Only text is supported.`);
		})
		.join('');
}

function parseToolCall(value: unknown): ToolCall {
	const fn = isRecord(value) && isRecord(value.function) ? value.function : undefined;
	if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof fn?.name !== 'string' || !fn.name) {
		throw invalidRequest('Each tool call needs an id and a function name.');
	}

	const args = typeof fn.arguments === 'string' && fn.arguments.trim() ? fn.arguments : '{}';
	let parsed: unknown;
	try {
		parsed = JSON.parse(args);
	} catch {
		parsed = undefined;
	}
	if (!isRecord(parsed)) throw invalidRequest(`Arguments of tool call "${value.id}" must be a JSON object.`);

	return { id: value.id, name: fn.name, arguments: args };
}

/**
 * Reads the history and enforces the OpenAI rule that every tool call is answered
 * before the conversation moves on. A model given only some of the results of
 * parallel calls tends to invent the rest.
 */
function parseMessages(items: unknown[]): { messages: ChatMessage[]; systemParts: string[] } {
	const messages: ChatMessage[] = [];
	const systemParts: string[] = [];
	const unanswered = new Map<string, string>();

	const requireAllAnswered = (): void => {
		if (unanswered.size > 0) {
			throw invalidRequest(`Missing results for tool calls: ${[...unanswered.keys()].join(', ')}.`);
		}
	};

	for (const item of items) {
		if (!isRecord(item)) throw invalidRequest('Each message must be a JSON object.');

		if (item.role === 'system' || item.role === 'developer') {
			const instruction = textFromContent(item.content, `${item.role} message`);
			if (instruction) systemParts.push(instruction);
		} else if (item.role === 'user') {
			requireAllAnswered();
			const content = textFromContent(item.content, 'user message');
			if (content) messages.push({ role: 'user', content });
		} else if (item.role === 'assistant') {
			requireAllAnswered();
			const content = textFromContent(item.content, 'assistant message');
			const toolCalls = Array.isArray(item.tool_calls) ? item.tool_calls.map(parseToolCall) : [];
			for (const call of toolCalls) unanswered.set(call.id, call.name);
			if (content || toolCalls.length > 0) messages.push({ role: 'assistant', content, toolCalls });
		} else if (item.role === 'tool') {
			const toolCallId = typeof item.tool_call_id === 'string' ? item.tool_call_id : '';
			const name = unanswered.get(toolCallId);
			if (name === undefined) throw invalidRequest('A tool result does not match any pending tool call.');
			unanswered.delete(toolCallId);
			messages.push({ role: 'tool', toolCallId, name, content: textFromContent(item.content, 'tool result') });
		} else {
			throw invalidRequest('Unsupported message role.');
		}
	}

	requireAllAnswered();
	return { messages, systemParts };
}

function parseTools(value: unknown): ToolDefinition[] {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) throw invalidRequest('tools must be an array.');

	return value.map((tool) => {
		const fn = isRecord(tool) && tool.type === 'function' && isRecord(tool.function) ? tool.function : undefined;
		if (typeof fn?.name !== 'string' || !fn.name) throw invalidRequest('Only named function tools are supported.');
		return {
			name: fn.name,
			...(typeof fn.description === 'string' ? { description: fn.description } : {}),
			...(isRecord(fn.parameters) ? { parameters: fn.parameters } : {}),
		};
	});
}

function parseToolChoice(value: unknown, tools: ToolDefinition[]): ToolChoice | undefined {
	if (value === undefined || value === null) return undefined;
	if (value === 'auto' || value === 'none' || value === 'required') return value;

	const name = isRecord(value) && isRecord(value.function) ? value.function.name : undefined;
	if (typeof name !== 'string' || !tools.some((tool) => tool.name === name)) {
		throw invalidRequest('tool_choice must be auto, none, required or one of the declared functions.');
	}
	return { name };
}

export function parseOpenAiChatRequest(body: unknown, maxOutputTokensLimit: number): ChatRequest {
	if (!isRecord(body)) throw invalidRequest('Request body must be a JSON object.');
	if (typeof body.model !== 'string' || !body.model) throw invalidRequest('Request must name a model.');
	if (!Array.isArray(body.messages) || body.messages.length === 0) {
		throw invalidRequest('Request must include a non-empty messages array.');
	}

	const { messages, systemParts } = parseMessages(body.messages);
	const last = messages.at(-1);
	if (!last || last.role === 'assistant') {
		throw invalidRequest('The conversation must end with a user message or tool results.');
	}

	const requestedTokens = body.max_completion_tokens ?? body.max_tokens ?? maxOutputTokensLimit;
	if (typeof requestedTokens !== 'number' || !Number.isFinite(requestedTokens) || requestedTokens < 1) {
		throw invalidRequest('max_tokens must be a positive number.');
	}

	const tools = parseTools(body.tools);
	const toolChoice = parseToolChoice(body.tool_choice, tools);
	const systemInstruction = systemParts.join('\n\n');
	return {
		model: body.model,
		stream: body.stream === true,
		messages,
		tools,
		maxOutputTokens: Math.min(Math.floor(requestedTokens), maxOutputTokensLimit),
		...(toolChoice ? { toolChoice } : {}),
		...(systemInstruction ? { systemInstruction } : {}),
		...(typeof body.temperature === 'number' ? { temperature: Math.max(0, Math.min(body.temperature, 2)) } : {}),
	};
}
