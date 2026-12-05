import { clientCancelled, inputTooLarge } from '../errors/gateway-error.ts';
import { ProviderError } from '../errors/provider-error.ts';
import type { ModelEntry } from '../providers/registry.ts';
import { createSessionKey, type SessionState, type SessionStore } from '../store/sessions.ts';
import type {
	ChatMessage,
	ChatRequest,
	CompletedEvent,
	ProviderRequest,
	ProviderStreamEvent,
	RequestKind,
	ToolCall,
} from '../types/types.ts';
import { findDivergence, fingerprint, type Divergence } from './history.ts';
import type { SessionLock } from './session-lock.ts';

/**
 * How history reached the provider:
 * stateless - full history, nothing retained
 * new       - full history, starting a retained chain
 * continued - only the unanswered messages, on top of the retained chain
 * restarted - the retained chain had expired, so a new one was started
 * reset     - the retained chain no longer matched the client's history, so a new one was started
 */
export type SessionMode = 'stateless' | 'new' | 'continued' | 'restarted' | 'reset';

/** Why a retained chain was abandoned. */
export type RebuildReason = Divergence['reason'] | 'no_fingerprint' | 'expired';

export type TurnReport = {
	mode?: SessionMode;
	sessionKey?: string;
	reason?: RebuildReason;
	detail?: string;
	/** Characters of instructions and tool definitions, which every turn has to carry. */
	fixedChars?: number;
	/** Characters of instructions, tools and messages sent to the provider. */
	sentChars?: number;
	/** What the same turn would have sent with the full history. */
	historyChars?: number;
};

export type Turn = {
	model: ModelEntry;
	request: ChatRequest;
	requestKind: RequestKind;
	sessionId: string | undefined;
	report(fields: TurnReport): void;
};

type ConversationOptions = {
	sessions: SessionStore;
	lock: SessionLock;
	maxInputChars: number;
};

export type Conversation = (turn: Turn, signal: AbortSignal) => AsyncGenerator<ProviderStreamEvent>;

const lastReplyEnd = (messages: ChatMessage[]): number =>
	messages.findLastIndex((message) => message.role === 'assistant') + 1;

/** Messages the provider has not answered yet: everything after the last assistant message. */
function unanswered(messages: ChatMessage[]): ChatMessage[] {
	return messages.slice(lastReplyEnd(messages));
}

/** Returns why the retained chain cannot be continued with this history, if it cannot. */
function whyRebuild(
	session: SessionState,
	messages: ChatMessage[],
): { reason: RebuildReason; detail?: string } | undefined {
	if (!session.history) return { reason: 'no_fingerprint' };
	return findDivergence(session.history, fingerprint(messages.slice(0, lastReplyEnd(messages))));
}

function sizeOf(messages: ChatMessage[]): number {
	return messages.reduce((total, message) => {
		const calls = message.role === 'assistant' ? message.toolCalls : [];
		return total + calls.reduce((sum, call) => sum + call.arguments.length, message.content.length);
	}, 0);
}

export function createConversation({ sessions, lock, maxInputChars }: ConversationOptions): Conversation {
	function providerRequest(turn: Turn, persist: boolean, continuationToken?: string): ProviderRequest {
		const { request } = turn;
		const messages = continuationToken ? unanswered(request.messages) : request.messages;

		const instructionChars = request.systemInstruction?.length ?? 0;
		const toolChars = request.tools.length ? JSON.stringify(request.tools).length : 0;
		const sentMessageChars = sizeOf(messages);
		const fixedChars = instructionChars + toolChars;
		turn.report({
			fixedChars,
			sentChars: fixedChars + sentMessageChars,
			historyChars: fixedChars + sizeOf(request.messages),
		});

		const size = instructionChars + sentMessageChars;
		if (size > maxInputChars) {
			throw inputTooLarge(`Input of ${size} characters exceeds the gateway limit of ${maxInputChars}.`);
		}

		return {
			model: turn.model.upstreamModel,
			messages,
			tools: request.tools,
			maxOutputTokens: request.maxOutputTokens,
			persist,
			...(request.systemInstruction ? { systemInstruction: request.systemInstruction } : {}),
			...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
			...(request.toolChoice ? { toolChoice: request.toolChoice } : {}),
			...(continuationToken ? { continuationToken } : {}),
		};
	}

	return async function* converse(turn, signal) {
		const { provider, upstreamModel } = turn.model;
		const sessionKey = turn.sessionId
			? createSessionKey(provider.id, turn.sessionId, turn.requestKind, upstreamModel)
			: undefined;

		// Titles, compaction and one-off generations carry everything they need. Chaining
		// them would only feed the provider stale context.
		if (!sessionKey || turn.requestKind !== 'primary' || !provider.supportsContinuation) {
			turn.report({ mode: 'stateless', ...(sessionKey ? { sessionKey } : {}) });
			yield* provider.stream(providerRequest(turn, false), signal);
			return;
		}

		const release = await lock(sessionKey);
		try {
			if (signal.aborted) throw clientCancelled();

			const session = sessions.get(sessionKey);
			// A chain that no longer matches is left in place until a new one replaces it,
			// so the reason is found again if this attempt fails.
			const rebuild = session ? whyRebuild(session, turn.request.messages) : undefined;
			const token = rebuild ? undefined : session?.continuationToken;
			turn.report({ sessionKey, mode: !session ? 'new' : rebuild ? 'reset' : 'continued', ...rebuild });

			let events = provider.stream(providerRequest(turn, true, token), signal);
			let next: IteratorResult<ProviderStreamEvent>;
			try {
				next = await events.next();
			} catch (error) {
				if (!token || !(error instanceof ProviderError) || error.kind !== 'session_expired') throw error;
				// The client sent the whole history, so rebuild the chain once without bothering the user.
				sessions.clear(sessionKey);
				turn.report({ mode: 'restarted', reason: 'expired' });
				events = provider.stream(providerRequest(turn, true), signal);
				next = await events.next();
			}

			let completed: CompletedEvent | undefined;
			let replyText = '';
			const replyCalls: ToolCall[] = [];
			try {
				while (!next.done) {
					if (next.value.type === 'completed') completed = next.value;
					else {
						if (next.value.type === 'text') replyText += next.value.text;
						else replyCalls.push(next.value.call);
						yield next.value;
					}
					next = await events.next();
				}
			} finally {
				await events.return(undefined);
			}
			if (!completed) return;

			// Commit only after the whole provider stream ended normally. The provider
			// withholds the token when the next turn must start again from full history.
			if (completed.continuationToken) {
				const reply: ChatMessage[] =
					replyText || replyCalls.length ? [{ role: 'assistant', content: replyText, toolCalls: replyCalls }] : [];
				sessions.save(sessionKey, {
					continuationToken: completed.continuationToken,
					history: fingerprint([...turn.request.messages, ...reply]),
				});
			} else {
				sessions.clear(sessionKey);
			}
			yield completed;
		} finally {
			release();
		}
	};
}
