import type { ModelInfo, Stats } from '../api.ts';
import { formatCompact, formatCost, formatCount, formatDuration } from '../format.ts';

const providerNames: Record<string, string> = { gemini: 'Gemini Interactions', 'openai-compatible': 'OpenAI-compatible' };

export function Models({ models, stats }: { models: ModelInfo[]; stats: Stats | undefined }) {
	return (
		<>
			<section className="pair">
				{models.map((model) => (
					<ModelCard key={model.id} model={model} stats={stats} />
				))}
			</section>
			{models.length < 2 && (
				<p className="muted">
					Only one provider is configured. To add another, set GEMINI_API_KEY or OPENAI_MODEL in .env; .env.example
					lists the settings.
				</p>
			)}
		</>
	);
}

function ModelCard({ model, stats }: { model: ModelInfo; stats: Stats | undefined }) {
	const row = stats?.by_model.find(
		(item) => item.provider_id === model.provider_id && item.model === model.upstream_model,
	);
	const usage: Array<[string, string]> = row
		? [
				['Requests', formatCount(row.requests)],
				['Failed', `${formatCount(row.failures)} (${formatCount(row.timeouts)} timeouts)`],
				['First token p50 / p95', `${formatDuration(row.first_token_p50_ms)} / ${formatDuration(row.first_token_p95_ms)}`],
				['Duration p50 / p95', `${formatDuration(row.duration_p50_ms)} / ${formatDuration(row.duration_p95_ms)}`],
				['Tokens in / cached', `${formatCompact(row.input_tokens)} / ${formatCompact(row.cached_tokens)}`],
				['Tokens out / thinking', `${formatCompact(row.output_tokens)} / ${formatCompact(row.thought_tokens)}`],
				['Estimated cost', formatCost(row.cost, stats!.currency)],
				['Tool calls', formatCount(row.tool_calls)],
			]
		: [];

	return (
		<article className="card">
			<h2>
				{model.id} <span className="muted">{model.upstream_model}</span>
			</h2>
			<Facts
				items={[
					['Provider', providerNames[model.provider_id] ?? model.provider_id],
					['Endpoint', model.endpoint],
					['History', model.keeps_history ? 'Kept by the provider; chains are continued' : 'Sent in full every turn'],
				]}
			/>
			{usage.length ? <Facts items={usage} /> : <p className="muted">{stats ? 'No requests in this window.' : 'Loading…'}</p>}
		</article>
	);
}

function Facts({ items }: { items: Array<[string, string]> }) {
	return (
		<dl className="facts">
			{items.map(([label, value]) => (
				<div key={label}>
					<dt className="muted">{label}</dt>
					<dd>{value}</dd>
				</div>
			))}
		</dl>
	);
}
