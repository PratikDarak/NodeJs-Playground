import type { Request, RequestHandler, Response } from 'express';
import { parseOpenAiChatRequest } from '../adapters/openai-request.ts';
import { createCompletionWriter } from '../adapters/openai-response.ts';
import { invalidRequest } from '../errors/gateway-error.ts';
import { trackerFor } from '../middleware/metrics.ts';
import type { ModelRegistry } from '../providers/registry.ts';
import type { Conversation } from '../services/conversation.ts';
import type { RequestKind } from '../types/types.ts';

const requestKinds: readonly string[] = ['primary', 'compaction', 'title', 'generate'] satisfies RequestKind[];
const MAX_SESSION_ID_LENGTH = 256;

function readRequestKind(req: Request): RequestKind {
	const kind = req.get('x-opencode-request-kind') || 'primary';
	if (!requestKinds.includes(kind)) throw invalidRequest('Unsupported OpenCode request kind.');
	return kind as RequestKind;
}

/** Optional: clients without a session ID are served statelessly. */
function readSessionId(req: Request): string | undefined {
	// OpenCode's plugin sends the first header; other clients can use the second.
	const sessionId = req.get('x-opencode-session-id') || req.get('x-session-id');
	if (sessionId && sessionId.length > MAX_SESSION_ID_LENGTH) {
		throw invalidRequest('Invalid session ID.');
	}
	return sessionId || undefined;
}

function abortWhenClientLeaves(res: Response): AbortSignal {
	const controller = new AbortController();
	if (res.destroyed) controller.abort();
	res.once('close', () => {
		if (!res.writableFinished) controller.abort();
	});
	return controller.signal;
}

type Dependencies = {
	models: ModelRegistry;
	converse: Conversation;
	maxOutputTokens: number;
};

export function chatCompletions({ models, converse, maxOutputTokens }: Dependencies): RequestHandler {
	return async (req, res) => {
		const tracker = trackerFor(res);
		const requestKind = readRequestKind(req);
		tracker?.set({ request_kind: requestKind });

		const sessionId = readSessionId(req);
		const request = parseOpenAiChatRequest(req.body, maxOutputTokens);
		const model = models.resolve(request.model);
		tracker?.set({ provider_id: model.provider.id, model: model.upstreamModel });

		tracker?.set({ tools_offered: request.tools.length });

		const writer = createCompletionWriter(res, model.id, request.stream);
		const events = converse(
			{
				model,
				request,
				requestKind,
				sessionId,
				report: (fields) => {
					tracker?.session(fields);
					// Reports arrive before the first output, so the client can be told how its turn was sent.
					if (res.headersSent) return;
					if (fields.mode) res.setHeader('x-gateway-session-mode', fields.mode);
					if (fields.reason) res.setHeader('x-gateway-session-reason', fields.reason);
				},
			},
			abortWhenClientLeaves(res),
		);

		for await (const event of events) {
			if (event.type === 'text') {
				tracker?.markFirstToken();
				writer.text(event.text);
			} else if (event.type === 'tool_call') {
				tracker?.markFirstToken();
				tracker?.addToolCall(event.call.name);
				writer.toolCall(event.call);
			} else {
				tracker?.complete(event.finishReason, event.usage);
				writer.finish(event);
			}
		}
	};
}
