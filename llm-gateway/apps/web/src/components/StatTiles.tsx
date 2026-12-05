import type { Aggregates, Latency, Sizes } from '../api.ts';
import {
	conversationChars,
	formatCompact,
	formatCost,
	formatCount,
	formatDuration,
	formatNotResent,
	formatShare,
} from '../format.ts';

type Props = { totals: Aggregates; latency: Latency; savings: Sizes; currency: string };

export function StatTiles({ totals, latency, savings, currency }: Props) {
	const successRate = totals.requests ? `${((totals.successes / totals.requests) * 100).toFixed(1)}%` : '–';
	const conversation = conversationChars(savings);
	const fixedPerTurn = savings.measured_turns ? savings.fixed_chars / savings.measured_turns : 0;
	const tiles = [
		{ label: 'Requests', value: formatCount(totals.requests), note: `${totals.cancellations} cancelled` },
		{ label: 'Success rate', value: successRate, note: `${totals.failures} failed, ${totals.timeouts} of them timeouts` },
		{
			label: 'Time to first token',
			value: formatDuration(latency.first_token_p50_ms),
			note: `p50 of successful requests · p95 ${formatDuration(latency.first_token_p95_ms)}`,
		},
		{
			label: 'Duration',
			value: formatDuration(latency.duration_p50_ms),
			note: `p50 of successful requests · p95 ${formatDuration(latency.duration_p95_ms)}`,
		},
		{
			label: 'Tokens',
			value: formatCompact(totals.total_tokens),
			note: `${formatCompact(totals.input_tokens)} in (${formatCompact(totals.cached_tokens)} cached), ${formatCompact(totals.output_tokens)} out (${formatCompact(totals.thought_tokens)} thinking)`,
		},
		{
			label: 'Estimated cost',
			value: formatCost(totals.cost, currency),
			note: totals.priced_requests
				? `from your prices, over ${formatCount(totals.priced_requests)} of ${formatCount(totals.successes)} successful requests`
				: 'no priced requests; see pricing.example.json',
		},
		{
			label: 'Conversation not resent',
			value: formatNotResent(savings),
			note: `${formatCompact(conversation.sent)} of ${formatCompact(conversation.full)} conversation characters sent in chains`,
		},
		{
			label: 'Fixed overhead',
			value: formatShare(savings.fixed_chars, savings.sent_chars),
			note: savings.measured_turns
				? `of characters sent: ${formatCompact(fixedPerTurn)} of instructions and tools per turn`
				: 'no measured turns yet',
		},
		{ label: 'Tool calls', value: formatCount(totals.tool_calls), note: 'requested by the model' },
	];

	return (
		<section className="tiles">
			{tiles.map((tile) => (
				<div className="card tile" key={tile.label}>
					<span className="muted">{tile.label}</span>
					<strong>{tile.value}</strong>
					<span className="muted small">{tile.note}</span>
				</div>
			))}
		</section>
	);
}
