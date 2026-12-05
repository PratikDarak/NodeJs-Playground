import { randomUUID } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import type { GatewayError } from '../errors/gateway-error.ts';
import type { TurnReport } from '../services/conversation.ts';
import type { Pricing } from '../services/pricing.ts';
import type { Telemetry } from '../services/telemetry.ts';
import type { MetricsStore, RequestMetric, RequestOutcome } from '../store/metrics.ts';
import type { FinishReason, ProviderUsage } from '../types/types.ts';

export type RequestTracker = {
	set(fields: Partial<Pick<RequestMetric, 'provider_id' | 'model' | 'request_kind' | 'tools_offered'>>): void;
	/** Records how the turn reached the provider. Later reports override earlier fields. */
	session(report: TurnReport): void;
	/** Records the tool's name only; arguments are never stored. */
	addToolCall(name: string): void;
	markFirstToken(): void;
	complete(finishReason: FinishReason, usage: ProviderUsage | undefined): void;
	fail(error: GatewayError): void;
};

function outcomeOf(statusCode: number, errorType: string | null): RequestOutcome {
	if (errorType === 'client_cancelled' || statusCode === 499) return 'cancelled';
	if (errorType === 'timeout' || statusCode === 504) return 'timeout';
	return errorType || statusCode >= 400 ? 'error' : 'success';
}

type Sinks = { store: MetricsStore; telemetry: Telemetry; pricing: Pricing };

function createTracker(res: Response, { store, telemetry, pricing }: Sinks): RequestTracker {
	const startedAt = Date.now();
	const metric: RequestMetric = {
		id: randomUUID(),
		created_at: startedAt,
		provider_id: 'unknown',
		model: null,
		request_kind: 'primary',
		session_hash: null,
		session_mode: null,
		session_reason: null,
		session_detail: null,
		fixed_chars: null,
		sent_chars: null,
		history_chars: null,
		cached_tokens: null,
		status_code: 0,
		outcome: 'success',
		finish_reason: null,
		duration_ms: 0,
		time_to_first_token_ms: null,
		input_tokens: null,
		output_tokens: null,
		total_tokens: null,
		thought_tokens: null,
		cost: null,
		error_type: null,
		error_detail: null,
		tools_offered: null,
		tool_calls: 0,
		tool_names: null,
	};
	const toolNames: string[] = [];
	let recorded = false;

	const persist = (statusCode: number, errorType: string | null): void => {
		if (recorded) return;
		recorded = true;
		try {
			const record: RequestMetric = {
				...metric,
				tool_calls: toolNames.length,
				tool_names: toolNames.length ? JSON.stringify(toolNames) : null,
				status_code: statusCode,
				error_type: errorType,
				outcome: outcomeOf(statusCode, errorType),
				duration_ms: Date.now() - startedAt,
			};
			// Counted first, so a database problem does not also blind live monitoring.
			telemetry.record(record);
			store.record(record);
		} catch {
			// Observability must never break an inference request.
		}
	};

	telemetry.begin();
	res.setHeader('x-request-id', metric.id);
	res.once('finish', () => persist(res.statusCode, metric.error_type));
	res.once('close', () => {
		if (!res.writableFinished) persist(499, 'client_cancelled');
	});

	return {
		set(fields) {
			Object.assign(metric, fields);
		},
		session({ mode, sessionKey, reason, detail, fixedChars, sentChars, historyChars }) {
			if (fixedChars !== undefined) metric.fixed_chars = fixedChars;
			if (mode) metric.session_mode = mode;
			if (sessionKey) metric.session_hash = sessionKey;
			if (reason) {
				metric.session_reason = reason;
				metric.session_detail = detail ?? null;
			}
			if (sentChars !== undefined) metric.sent_chars = sentChars;
			if (historyChars !== undefined) metric.history_chars = historyChars;
		},
		addToolCall(name) {
			toolNames.push(name);
		},
		markFirstToken() {
			metric.time_to_first_token_ms ??= Date.now() - startedAt;
		},
		complete(finishReason, usage) {
			metric.finish_reason = finishReason;
			metric.input_tokens = usage?.inputTokens ?? null;
			metric.cached_tokens = usage?.cachedTokens ?? null;
			metric.output_tokens = usage?.outputTokens ?? null;
			metric.total_tokens = usage?.totalTokens ?? null;
			metric.thought_tokens = usage?.thoughtTokens ?? null;
			metric.cost = (usage && metric.model ? pricing.estimate(metric.model, usage) : undefined) ?? null;
		},
		fail(error) {
			metric.error_type = error.metricType;
			metric.error_detail = error.detail ?? null;
		},
	};
}

/** Mounted ahead of authentication and body parsing so that rejected requests are recorded too. */
export function trackRequests(sinks: Sinks): RequestHandler {
	return (_req, res, next) => {
		res.locals.tracker = createTracker(res, sinks);
		next();
	};
}

export function trackerFor(res: Response): RequestTracker | undefined {
	return res.locals.tracker as RequestTracker | undefined;
}
