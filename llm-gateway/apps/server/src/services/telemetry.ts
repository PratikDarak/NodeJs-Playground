import type { RequestMetric } from '../store/metrics.ts';

/**
 * Live counters in the Prometheus text format. They start at zero with the process,
 * as Prometheus expects; history is the job of whatever scrapes them. Labels only
 * take values the gateway itself defines, never session IDs or request content.
 */
export type Telemetry = {
	/** Marks a request as being served. */
	begin(): void;
	record(metric: RequestMetric): void;
	render(): string;
};

type Labels = Record<string, string>;

const SECONDS_BUCKETS = [0.25, 0.5, 1, 2, 5, 10, 20, 30, 60, 120];

const escape = (value: string): string => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');

const labelText = (labels: Labels): string =>
	Object.entries(labels)
		.map(([name, value]) => `${name}="${escape(value)}"`)
		.join(',');

const sample = (name: string, labels: string, value: number): string =>
	labels ? `${name}{${labels}} ${value}` : `${name} ${value}`;

const header = (name: string, type: string, help: string): string[] => [`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`];

function counter(name: string, help: string) {
	const values = new Map<string, number>();
	return {
		add(labels: Labels, amount = 1): void {
			const key = labelText(labels);
			values.set(key, (values.get(key) ?? 0) + amount);
		},
		render: (): string[] => [
			...header(name, 'counter', help),
			...[...values].map(([labels, value]) => sample(name, labels, value)),
		],
	};
}

function histogram(name: string, help: string) {
	const series = new Map<string, { buckets: number[]; sum: number; count: number }>();
	return {
		observe(labels: Labels, value: number): void {
			const key = labelText(labels);
			let item = series.get(key);
			if (!item) series.set(key, (item = { buckets: SECONDS_BUCKETS.map(() => 0), sum: 0, count: 0 }));
			// Buckets are cumulative: each counts every observation at or below its bound.
			SECONDS_BUCKETS.forEach((bound, index) => {
				if (value <= bound) item.buckets[index]! += 1;
			});
			item.sum += value;
			item.count += 1;
		},
		render: (): string[] => [
			...header(name, 'histogram', help),
			...[...series].flatMap(([labels, item]) => [
				...SECONDS_BUCKETS.map((bound, index) => sample(`${name}_bucket`, `${labels},le="${bound}"`, item.buckets[index]!)),
				sample(`${name}_bucket`, `${labels},le="+Inf"`, item.count),
				sample(`${name}_sum`, labels, item.sum),
				sample(`${name}_count`, labels, item.count),
			]),
		],
	};
}

export function createTelemetry(currency: string): Telemetry {
	const startedAt = Date.now() / 1000;
	let inFlight = 0;

	const requests = counter('gateway_requests_total', 'Chat completion requests, by outcome.');
	const errors = counter('gateway_errors_total', 'Unsuccessful requests, by error type.');
	const tokens = counter(
		'gateway_tokens_total',
		'Tokens reported by providers. cached_input is part of input and thinking is part of output.',
	);
	const cost = counter('gateway_estimated_cost_total', 'Cost estimated from the configured price file.');
	const toolCalls = counter('gateway_tool_calls_total', 'Tool calls requested by models.');
	const turns = counter('gateway_session_turns_total', 'How history reached the provider, and why chains were rebuilt.');
	const duration = histogram('gateway_request_duration_seconds', 'Time from request to end of response.');
	const firstToken = histogram('gateway_time_to_first_token_seconds', 'Time from request to first output.');

	return {
		begin() {
			inFlight += 1;
		},
		record(metric) {
			inFlight -= 1;
			const model = { provider: metric.provider_id, model: metric.model ?? 'unknown' };
			requests.add({ ...model, outcome: metric.outcome, kind: metric.request_kind });
			if (metric.error_type) errors.add({ ...model, type: metric.error_type });

			const counts = {
				input: metric.input_tokens,
				cached_input: metric.cached_tokens,
				output: metric.output_tokens,
				thinking: metric.thought_tokens,
			};
			for (const [type, count] of Object.entries(counts)) {
				if (count !== null) tokens.add({ ...model, type }, count);
			}
			if (metric.cost !== null) cost.add({ ...model, currency }, metric.cost);
			if (metric.tool_calls) toolCalls.add(model, metric.tool_calls);
			if (metric.session_mode) {
				turns.add({ provider: model.provider, mode: metric.session_mode, reason: metric.session_reason ?? 'none' });
			}

			duration.observe({ ...model, outcome: metric.outcome }, metric.duration_ms / 1000);
			if (metric.time_to_first_token_ms !== null) firstToken.observe(model, metric.time_to_first_token_ms / 1000);
		},
		render() {
			const lines = [
				...[requests, errors, tokens, cost, toolCalls, turns, duration, firstToken].flatMap((item) => item.render()),
				...header('gateway_requests_in_flight', 'gauge', 'Requests being served now.'),
				sample('gateway_requests_in_flight', '', inFlight),
				...header('process_start_time_seconds', 'gauge', 'Start time of the process since the Unix epoch.'),
				sample('process_start_time_seconds', '', startedAt),
				...header('process_resident_memory_bytes', 'gauge', 'Resident memory size.'),
				sample('process_resident_memory_bytes', '', process.memoryUsage.rss()),
			];
			return `${lines.join('\n')}\n`;
		},
	};
}
