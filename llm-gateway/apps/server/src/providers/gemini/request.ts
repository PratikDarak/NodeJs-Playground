import type { ChatMessage, ProviderRequest, ToolChoice, ToolDefinition } from '../../types/types.ts';

type JsonRecord = Record<string, unknown>;

// Gemini signs its function calls and rejects an unsigned one in the current turn.
// The OpenAI format cannot carry signatures, so rebuilt history uses this
// placeholder, which the API accepts in their place.
const PLACEHOLDER_SIGNATURE = 'skip_thought_signature_validator';

const textContent = (text: string): JsonRecord[] => [{ type: 'text', text }];

function toInput(messages: ChatMessage[]): JsonRecord[] {
	const currentTurnStart = messages.findLastIndex((message) => message.role === 'user');

	return messages.flatMap((message, index): JsonRecord[] => {
		switch (message.role) {
			case 'user':
				return [{ type: 'user_input', content: textContent(message.content) }];
			case 'tool':
				return [{ type: 'function_result', name: message.name, call_id: message.toolCallId, result: message.content }];
			case 'assistant':
				return [
					...(message.content ? [{ type: 'model_output', content: textContent(message.content) }] : []),
					...message.toolCalls.map((call) => ({
						type: 'function_call',
						id: call.id,
						name: call.name,
						arguments: JSON.parse(call.arguments) as unknown,
						...(index > currentTurnStart ? { signature: PLACEHOLDER_SIGNATURE } : {}),
					})),
				];
		}
	});
}

const toTool = (tool: ToolDefinition): JsonRecord => ({ type: 'function', ...tool });

function toToolChoice(choice: ToolChoice): unknown {
	if (typeof choice === 'object') return { allowed_tools: { mode: 'any', tools: [choice.name] } };
	return choice === 'required' ? 'any' : choice;
}

export function toRequestBody(request: ProviderRequest): JsonRecord {
	// "auto" is Gemini's default, so it is not sent.
	const toolChoice = request.toolChoice === 'auto' ? undefined : request.toolChoice;

	return {
		model: request.model,
		input: toInput(request.messages),
		stream: true,
		store: request.persist,
		generation_config: {
			max_output_tokens: request.maxOutputTokens,
			...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
			...(toolChoice && request.tools.length ? { tool_choice: toToolChoice(toolChoice) } : {}),
		},
		// Tools and instructions are not retained with an interaction; send them every turn.
		...(request.tools.length ? { tools: request.tools.map(toTool) } : {}),
		...(request.systemInstruction ? { system_instruction: request.systemInstruction } : {}),
		...(request.continuationToken ? { previous_interaction_id: request.continuationToken } : {}),
	};
}
