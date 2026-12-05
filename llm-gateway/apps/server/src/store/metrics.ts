import type Database from 'better-sqlite3';

export type RequestOutcome = 'success' | 'error' | 'timeout' | 'cancelled';

export type RequestMetric = {
	id: string;
	created_at: number;
	provider_id: string;
	model: string | null;
	request_kind: string;
	session_hash: string | null;
	session_mode: string | null;
	session_reason: string | null;
	/** Where the histories differed: positions and roles only. */
	session_detail: string | null;
	fixed_chars: number | null;
	sent_chars: number | null;
	history_chars: number | null;
	cached_tokens: number | null;
	status_code: number;
	outcome: RequestOutcome;
	finish_reason: string | null;
	duration_ms: number;
	time_to_first_token_ms: number | null;
	input_tokens: number | null;
	output_tokens: number | null;
	total_tokens: number | null;
	/** Part of output_tokens. */
	thought_tokens: number | null;
	/** Estimated when the request was recorded, from the prices configured then. */
	cost: number | null;
	error_type: string | null;
	error_detail: string | null;
	tools_offered: number | null;
	tool_calls: number | null;
	/** JSON array of tool names. */
	tool_names: string | null;
};

export type RequestPage = {
	limit: number;
	outcome?: RequestOutcome;
	/** Return rows older than this position. */
	before?: { createdAt: number; id: string };
};

// Turns that took part in a retained chain.
const chained = "session_hash IS NOT NULL AND session_mode IS NOT NULL AND session_mode != 'stateless'";
// Sizes are compared on successful turns only, so failed attempts do not skew the saving.
// Turns recorded before the fixed part was measured cannot be split, so they are left out.
const measured = "outcome = 'success' AND fixed_chars IS NOT NULL";
const savings = `
	COALESCE(SUM(${measured}), 0) AS measured_turns,
	COALESCE(SUM(CASE WHEN ${measured} THEN fixed_chars END), 0) AS fixed_chars,
	COALESCE(SUM(CASE WHEN ${measured} THEN sent_chars END), 0) AS sent_chars,
	COALESCE(SUM(CASE WHEN ${measured} THEN history_chars END), 0) AS history_chars
`;
// Enough of the hash to identify a chain without exposing the whole key.
export const SESSION_ID_LENGTH = 16;
const MAX_SESSIONS = 50;
const MAX_TURNS = 200;

type ListedRow = Omit<RequestMetric, 'session_hash'> & { session: string | null };

export type MetricsStore = ReturnType<typeof createMetricsStore>;

const aggregates = `
	COUNT(*) AS requests,
	COALESCE(SUM(outcome = 'success'), 0) AS successes,
	COALESCE(SUM(outcome IN ('error', 'timeout')), 0) AS failures,
	COALESCE(SUM(outcome = 'timeout'), 0) AS timeouts,
	COALESCE(SUM(outcome = 'cancelled'), 0) AS cancellations,
	COALESCE(SUM(input_tokens), 0) AS input_tokens,
	COALESCE(SUM(output_tokens), 0) AS output_tokens,
	COALESCE(SUM(total_tokens), 0) AS total_tokens,
	COALESCE(SUM(tool_calls), 0) AS tool_calls,
	COALESCE(SUM(cached_tokens), 0) AS cached_tokens,
	COALESCE(SUM(thought_tokens), 0) AS thought_tokens,
	SUM(cost) AS cost,
	COUNT(cost) AS priced_requests,
	ROUND(AVG(duration_ms), 1) AS avg_duration_ms,
	ROUND(AVG(time_to_first_token_ms), 1) AS avg_time_to_first_token_ms
`;

const parseNames = (names: string | null): string[] => (names ? (JSON.parse(names) as string[]) : []);

type TimingRow = { provider_id: string; model: string | null; duration_ms: number; time_to_first_token_ms: number | null };

/** Nearest-rank percentile of values sorted in ascending order. */
const percentile = (sorted: number[], share: number): number | null =>
	sorted[Math.ceil(share * sorted.length) - 1] ?? null;

function latencyOf(rows: TimingRow[]) {
	const ascending = (a: number, b: number): number => a - b;
	const durations = rows.map((row) => row.duration_ms).sort(ascending);
	const firstTokens = rows.flatMap((row) => row.time_to_first_token_ms ?? []).sort(ascending);
	return {
		duration_p50_ms: percentile(durations, 0.5),
		duration_p95_ms: percentile(durations, 0.95),
		first_token_p50_ms: percentile(firstTokens, 0.5),
		first_token_p95_ms: percentile(firstTokens, 0.95),
	};
}

export function createMetricsStore(database: Database.Database) {
	const insert = database.prepare(`
		INSERT INTO request_metrics (
			id, created_at, provider_id, model, request_kind, session_hash, session_mode,
			session_reason, session_detail, fixed_chars, sent_chars, history_chars, cached_tokens,
			status_code, outcome, finish_reason, duration_ms, time_to_first_token_ms,
			input_tokens, output_tokens, total_tokens, thought_tokens, cost, error_type, error_detail,
			tools_offered, tool_calls, tool_names
		) VALUES (
			@id, @created_at, @provider_id, @model, @request_kind, @session_hash, @session_mode,
			@session_reason, @session_detail, @fixed_chars, @sent_chars, @history_chars, @cached_tokens,
			@status_code, @outcome, @finish_reason, @duration_ms, @time_to_first_token_ms,
			@input_tokens, @output_tokens, @total_tokens, @thought_tokens, @cost, @error_type, @error_detail,
			@tools_offered, @tool_calls, @tool_names
		)
	`);
	const totals = database.prepare(`SELECT ${aggregates} FROM request_metrics WHERE created_at >= ?`);
	const overTime = database.prepare(`
		SELECT CAST(created_at / @bucket AS INTEGER) * CAST(@bucket AS INTEGER) AS bucket_start, ${aggregates}
		FROM request_metrics WHERE created_at >= @since
		GROUP BY bucket_start ORDER BY bucket_start
	`);
	const byModel = database.prepare(`
		SELECT provider_id, model, request_kind, ${aggregates}
		FROM request_metrics WHERE created_at >= ?
		GROUP BY provider_id, model, request_kind
		ORDER BY requests DESC
	`);
	const perModel = database.prepare(`
		SELECT provider_id, model, ${aggregates}
		FROM request_metrics WHERE created_at >= ? AND model IS NOT NULL
		GROUP BY provider_id, model
	`);
	// Percentiles describe successful requests; failures end early or hit timeouts.
	const timings = database.prepare(`
		SELECT provider_id, model, duration_ms, time_to_first_token_ms
		FROM request_metrics WHERE created_at >= ? AND outcome = 'success'
	`);
	const byStatus = database.prepare(`
		SELECT status_code, COUNT(*) AS requests
		FROM request_metrics WHERE created_at >= ?
		GROUP BY status_code ORDER BY status_code
	`);
	const bySessionMode = database.prepare(`
		SELECT session_mode, COUNT(*) AS requests, COALESCE(SUM(input_tokens), 0) AS input_tokens
		FROM request_metrics WHERE created_at >= ? AND session_mode IS NOT NULL
		GROUP BY session_mode ORDER BY requests DESC
	`);
	const bySessionReason = database.prepare(`
		SELECT session_reason, COUNT(*) AS requests
		FROM request_metrics WHERE created_at >= ? AND session_reason IS NOT NULL
		GROUP BY session_reason ORDER BY requests DESC
	`);
	const chainSavings = database.prepare(`
		SELECT ${savings} FROM request_metrics WHERE created_at >= ? AND ${chained}
	`);
	const sessionList = database.prepare(`
		SELECT substr(session_hash, 1, ${SESSION_ID_LENGTH}) AS id, provider_id, model,
			MIN(created_at) AS first_seen_at, MAX(created_at) AS last_seen_at,
			COUNT(*) AS turns,
			SUM(session_mode = 'continued') AS continued,
			SUM(session_mode IN ('reset', 'restarted')) AS rebuilt,
			SUM(outcome != 'success') AS unsuccessful,
			COALESCE(SUM(input_tokens), 0) AS input_tokens,
			COALESCE(SUM(cached_tokens), 0) AS cached_tokens,
			SUM(cost) AS cost,
			${savings}
		FROM request_metrics WHERE created_at >= ? AND ${chained}
		GROUP BY session_hash
		ORDER BY last_seen_at DESC LIMIT ${MAX_SESSIONS}
	`);
	// The newest turns of one chain; the range lets SQLite use the session index.
	const sessionTurns = database.prepare(`
		SELECT id, created_at, session_mode, session_reason, session_detail, outcome, finish_reason,
			fixed_chars, sent_chars, history_chars, input_tokens, cached_tokens, cost, tool_names, error_type
		FROM request_metrics
		WHERE session_hash >= @id AND session_hash < @id || 'g' AND ${chained}
		ORDER BY created_at DESC, id DESC LIMIT ${MAX_TURNS}
	`);
	const byTool = database.prepare(`
		SELECT tool.value AS name, COUNT(*) AS calls
		FROM request_metrics, json_each(request_metrics.tool_names) AS tool
		WHERE created_at >= ?
		GROUP BY tool.value ORDER BY calls DESC LIMIT 15
	`);
	const errors = database.prepare(`
		SELECT error_type, error_detail, COUNT(*) AS requests, MAX(created_at) AS last_seen_at
		FROM request_metrics WHERE created_at >= ? AND error_type IS NOT NULL
		GROUP BY error_type, error_detail ORDER BY requests DESC LIMIT 20
	`);
	const page = database.prepare(`
		SELECT id, created_at, provider_id, model, request_kind, substr(session_hash, 1, 8) AS session,
			session_mode, session_reason, session_detail, fixed_chars, sent_chars, history_chars, cached_tokens,
			status_code, outcome, finish_reason, duration_ms, time_to_first_token_ms,
			input_tokens, output_tokens, total_tokens, thought_tokens, cost, error_type, error_detail,
			tools_offered, tool_calls, tool_names
		FROM request_metrics
		WHERE (@outcome IS NULL OR outcome = @outcome)
			AND (@beforeAt IS NULL OR (created_at, id) < (@beforeAt, @beforeId))
		ORDER BY created_at DESC, id DESC
		LIMIT @limit
	`);
	const prune = database.prepare('DELETE FROM request_metrics WHERE created_at < ?');

	return {
		record(metric: RequestMetric): void {
			insert.run(metric);
		},
		summary(windowMs: number, bucketMs: number) {
			const since = Date.now() - windowMs;
			const timed = timings.all(since) as TimingRow[];
			const models = perModel.all(since) as Array<{ provider_id: string; model: string }>;
			return {
				window_ms: windowMs,
				bucket_ms: bucketMs,
				generated_at: new Date().toISOString(),
				totals: totals.get(since),
				over_time: overTime.all({ since, bucket: bucketMs }),
				by_provider_model_and_kind: byModel.all(since),
				latency: latencyOf(timed),
				by_model: models.map((row) => ({
					...row,
					...latencyOf(timed.filter((item) => item.provider_id === row.provider_id && item.model === row.model)),
				})),
				by_http_status: byStatus.all(since),
				by_session_mode: bySessionMode.all(since),
				by_session_reason: bySessionReason.all(since),
				chain_savings: chainSavings.get(since),
				by_tool: byTool.all(since),
				errors: errors.all(since),
			};
		},
		list({ limit, outcome, before }: RequestPage) {
			const rows = page.all({
				limit,
				outcome: outcome ?? null,
				beforeAt: before?.createdAt ?? null,
				beforeId: before?.id ?? null,
			}) as ListedRow[];
			return rows.map((row) => ({ ...row, tool_names: parseNames(row.tool_names) }));
		},
		sessions(windowMs: number) {
			return sessionList.all(Date.now() - windowMs);
		},
		/** Oldest first. */
		sessionTurns(id: string) {
			const rows = sessionTurns.all({ id }) as Array<{ tool_names: string | null }>;
			return rows.reverse().map((row) => ({ ...row, tool_names: parseNames(row.tool_names) }));
		},
		deleteOlderThan(timestamp: number): void {
			prune.run(timestamp);
		},
	};
}
