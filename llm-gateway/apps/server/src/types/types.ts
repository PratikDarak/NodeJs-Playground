export type ToolCall = {
	id: string;
	name: string;
	/** JSON object encoded as text, as in the OpenAI format. */
	arguments: string;
};

/** Provider-neutral message. */
export type ChatMessage =
	| { role: 'user'; content: string }
	| { role: 'assistant'; content: string; toolCalls: ToolCall[] }
	| { role: 'tool'; toolCallId: string; name: string; content: string };

export type ToolDefinition = {
	name: string;
	description?: string;
	/** JSON Schema of the arguments. */
	parameters?: Record<string, unknown>;
};

export type ToolChoice = 'auto' | 'none' | 'required' | { name: string };

export type RequestKind = 'primary' | 'compaction' | 'title' | 'generate';

export type ChatRequest = {
	model: string;
	stream: boolean;
	/** Full history as sent by the client, ending with a user message or tool results. */
	messages: ChatMessage[];
	tools: ToolDefinition[];
	toolChoice?: ToolChoice;
	systemInstruction?: string;
	maxOutputTokens: number;
	temperature?: number;
};

export type ProviderRequest = {
	model: string;
	messages: ChatMessage[];
	tools: ToolDefinition[];
	toolChoice?: ToolChoice;
	systemInstruction?: string;
	maxOutputTokens: number;
	temperature?: number;
	/** Ask the provider to retain this turn so that a later one can continue it. */
	persist: boolean;
	/** Opaque handle to earlier turns held by the provider. */
	continuationToken?: string;
};

export type ProviderUsage = {
	inputTokens?: number;
	/** Part of the input the provider served from its cache. */
	cachedTokens?: number;
	/** Everything the model generated, thinking included. */
	outputTokens?: number;
	/** Part of the output the model spent reasoning. */
	thoughtTokens?: number;
	totalTokens?: number;
};

export type FinishReason = 'stop' | 'length' | 'tool_calls';

export type CompletedEvent = {
	type: 'completed';
	finishReason: FinishReason;
	/** Present only when the next turn can safely build on this one. */
	continuationToken?: string;
	usage?: ProviderUsage;
};

export type ProviderStreamEvent =
	| { type: 'text'; text: string }
	| { type: 'tool_call'; call: ToolCall }
	| CompletedEvent;
