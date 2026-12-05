export const windows = ['1h', '24h', '7d', '30d'] as const;
export type TimeWindow = (typeof windows)[number];

export const outcomes = ['success', 'error', 'timeout', 'cancelled'] as const;
export type Outcome = (typeof outcomes)[number];

export type Aggregates = {
	requests: number;
	successes: number;
	failures: number;
	timeouts: number;
	cancellations: number;
	input_tokens: number;
	output_tokens: number;
	total_tokens: number;
	tool_calls: number;
	cached_tokens: number;
	thought_tokens: number;
	/** Estimated; null when no request in the group had a price. */
	cost: number | null;
	priced_requests: number;
	avg_duration_ms: number | null;
	avg_time_to_first_token_ms: number | null;
};

/**
 * Characters over the measured turns: what was sent, what full histories would have needed, and the
 * fixed part (instructions and tools) included in both.
 */
export type Sizes = { measured_turns: number; fixed_chars: number; sent_chars: number; history_chars: number };

export type SessionSummary = Sizes & {
	id: string;
	provider_id: string;
	model: string | null;
	first_seen_at: number;
	last_seen_at: number;
	turns: number;
	continued: number;
	rebuilt: number;
	unsuccessful: number;
	input_tokens: number;
	cached_tokens: number;
	cost: number | null;
};

export type SessionTurn = {
	id: string;
	created_at: number;
	session_mode: string;
	session_reason: string | null;
	session_detail: string | null;
	outcome: Outcome;
	finish_reason: string | null;
	fixed_chars: number | null;
	sent_chars: number | null;
	history_chars: number | null;
	input_tokens: number | null;
	cached_tokens: number | null;
	cost: number | null;
	tool_names: string[];
	error_type: string | null;
};

/** Percentiles over successful requests. */
export type Latency = {
	duration_p50_ms: number | null;
	duration_p95_ms: number | null;
	first_token_p50_ms: number | null;
	first_token_p95_ms: number | null;
};

export type ModelInfo = {
	id: string;
	upstream_model: string;
	provider_id: string;
	endpoint: string;
	keeps_history: boolean;
};

export type Stats = {
	currency: string;
	latency: Latency;
	window_ms: number;
	bucket_ms: number;
	generated_at: string;
	totals: Aggregates;
	over_time: Array<Aggregates & { bucket_start: number }>;
	by_provider_model_and_kind: Array<Aggregates & { provider_id: string; model: string | null; request_kind: string }>;
	by_model: Array<Aggregates & Latency & { provider_id: string; model: string }>;
	by_session_mode: Array<{ session_mode: string; requests: number; input_tokens: number }>;
	by_tool: Array<{ name: string; calls: number }>;
	by_session_reason: Array<{ session_reason: string; requests: number }>;
	chain_savings: Sizes;
	errors: Array<{ error_type: string; error_detail: string | null; requests: number; last_seen_at: number }>;
};

export type RequestRow = {
	id: string;
	created_at: number;
	model: string | null;
	request_kind: string;
	session: string | null;
	session_mode: string | null;
	status_code: number;
	outcome: Outcome;
	finish_reason: string | null;
	duration_ms: number;
	time_to_first_token_ms: number | null;
	input_tokens: number | null;
	output_tokens: number | null;
	thought_tokens: number | null;
	cost: number | null;
	error_type: string | null;
	error_detail: string | null;
	tools_offered: number | null;
	tool_names: string[];
};

export type RequestsPage = { requests: RequestRow[]; next_cursor: string | null };

export class UnauthorizedError extends Error {}

async function get<T>(path: string, apiKey: string, signal: AbortSignal): Promise<T> {
	const response = await fetch(path, { headers: { authorization: `Bearer ${apiKey}` }, signal });
	if (response.status === 401) throw new UnauthorizedError('The gateway rejected this key.');

	const body = (await response.json().catch(() => undefined)) as { error?: { message?: string } } | undefined;
	if (!response.ok || !body) {
		throw new Error(body?.error?.message ?? `Could not reach the gateway (HTTP ${response.status}).`);
	}
	return body as T;
}

export function fetchStats(apiKey: string, window: TimeWindow, signal: AbortSignal): Promise<Stats> {
	return get(`/api/stats?window=${window}`, apiKey, signal);
}

export function fetchProviders(apiKey: string, signal: AbortSignal): Promise<{ models: ModelInfo[] }> {
	return get('/api/providers', apiKey, signal);
}

export function fetchSessions(apiKey: string, window: TimeWindow, signal: AbortSignal): Promise<{ sessions: SessionSummary[] }> {
	return get(`/api/sessions?window=${window}`, apiKey, signal);
}

export function fetchSession(apiKey: string, id: string, signal: AbortSignal): Promise<{ id: string; turns: SessionTurn[] }> {
	return get(`/api/sessions/${id}`, apiKey, signal);
}

export function fetchRequests(
	apiKey: string,
	{ outcome, cursor }: { outcome: Outcome | ''; cursor?: string },
	signal: AbortSignal,
): Promise<RequestsPage> {
	const query = new URLSearchParams({ limit: '25' });
	if (outcome) query.set('outcome', outcome);
	if (cursor) query.set('cursor', cursor);
	return get(`/api/requests?${query}`, apiKey, signal);
}
