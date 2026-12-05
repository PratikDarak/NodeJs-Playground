import { createHash } from 'node:crypto';
import type { ChatMessage, ToolCall } from '../types/types.ts';

/**
 * A retained chain is only valid while the provider and the client remember the same
 * conversation. The gateway keeps one short hash per message, never the text, and
 * compares them with the history the client sends next.
 *
 * Differences a client may introduce without changing the conversation are ignored:
 * line endings, whitespace around a message, key order and spacing of tool arguments,
 * and one reply being split over several assistant messages. Everything else counts,
 * because indentation and inner spacing carry meaning in code.
 */
export type Fingerprint = string[];

export type Divergence = {
	reason: 'history_changed' | 'history_shortened' | 'history_extended';
	/** Where the histories part ways. Holds positions and roles only. */
	detail: string;
};

const roles: Record<string, string> = { u: 'user', a: 'assistant', t: 'tool result' };

const normaliseText = (text: string): string => text.replace(/\r\n?/g, '\n').trim();

function sortKeys(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(sortKeys);
	if (typeof value !== 'object' || value === null) return value;
	return Object.fromEntries(
		Object.entries(value)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([key, item]) => [key, sortKeys(item)]),
	);
}

const normaliseCall = (call: ToolCall): unknown => [call.id, call.name, sortKeys(JSON.parse(call.arguments))];

function mergeAssistantMessages(messages: ChatMessage[]): ChatMessage[] {
	const merged: ChatMessage[] = [];
	for (const message of messages) {
		const previous = merged.at(-1);
		if (message.role === 'assistant' && previous?.role === 'assistant') {
			merged[merged.length - 1] = {
				role: 'assistant',
				content: previous.content + message.content,
				toolCalls: [...previous.toolCalls, ...message.toolCalls],
			};
		} else {
			merged.push(message);
		}
	}
	return merged;
}

function hashMessage(message: ChatMessage): string {
	const content = normaliseText(message.content);
	const parts =
		message.role === 'assistant'
			? [message.role, content, message.toolCalls.map(normaliseCall)]
			: message.role === 'tool'
				? [message.role, message.toolCallId, content]
				: [message.role, content];
	// The first letter keeps the role readable when reporting where histories differ.
	return message.role[0] + createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);
}

export function fingerprint(messages: ChatMessage[]): Fingerprint {
	return mergeAssistantMessages(messages).map(hashMessage);
}

/** Compares what the provider holds with the part of the client's history it should match. */
export function findDivergence(held: Fingerprint, sent: Fingerprint): Divergence | undefined {
	const shared = Math.min(held.length, sent.length);
	for (let index = 0; index < shared; index++) {
		if (held[index] !== sent[index]) {
			const role = roles[sent[index]![0]!] ?? 'message';
			return { reason: 'history_changed', detail: `message ${index + 1} of ${held.length} (${role}) differs` };
		}
	}
	if (held.length === sent.length) return undefined;
	return {
		reason: sent.length < held.length ? 'history_shortened' : 'history_extended',
		detail: `gateway held ${held.length} messages, client sent ${sent.length}`,
	};
}
