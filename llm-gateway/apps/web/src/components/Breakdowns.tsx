import type { Stats } from '../api.ts';
import { reasonLabel, sessionModes } from '../labels.ts';
import { formatCompact, formatCost, formatCount, formatDuration, formatTime } from '../format.ts';

type BarRow = { name: string; value: number; note?: string };

function BarList({ rows, empty }: { rows: BarRow[]; empty: string }) {
	if (!rows.length) return <p className="muted">{empty}</p>;
	const max = Math.max(...rows.map((row) => row.value));

	return (
		<ul className="bars">
			{rows.map((row) => (
				<li key={row.name} title={`${row.name}: ${formatCount(row.value)}${row.note ? ` · ${row.note}` : ''}`}>
					<span>{row.name}</span>
					<span className="track">
						<i style={{ width: `${(row.value / max) * 100}%` }} />
					</span>
					<b>{formatCount(row.value)}</b>
				</li>
			))}
		</ul>
	);
}

export function Breakdowns({ stats }: { stats: Stats }) {
	return (
		<>
			<section className="pair">
				<div className="card">
					<h2>Requests by session mode</h2>
					<BarList
						empty="No requests in this window."
						rows={stats.by_session_mode.map((row) => ({
							name: sessionModes[row.session_mode] ?? row.session_mode,
							value: row.requests,
							note: `${formatCompact(row.input_tokens)} input tokens`,
						}))}
					/>
				</div>
				<div className="card">
					<h2>Tool calls by tool</h2>
					<BarList
						empty="No tool calls in this window."
						rows={stats.by_tool.map((row) => ({ name: row.name, value: row.calls }))}
					/>
				</div>
			</section>

			<section className="card">
				<h2>Why chains were rebuilt</h2>
				<BarList
					empty="No chain was rebuilt in this window."
					rows={stats.by_session_reason.map((row) => ({ name: reasonLabel(row.session_reason), value: row.requests }))}
				/>
			</section>

			<section className="card">
				<h2>Models and request types</h2>
				<div className="scroll">
					<table>
						<thead>
							<tr>
								<th>Provider</th>
								<th>Model</th>
								<th>Type</th>
								<th className="number">Requests</th>
								<th className="number">Failed</th>
								<th className="number">Tokens</th>
								<th className="number">Est. cost</th>
								<th className="number">First token</th>
								<th className="number">Duration</th>
							</tr>
						</thead>
						<tbody>
							{stats.by_provider_model_and_kind.map((row) => (
								<tr key={`${row.provider_id}/${row.model}/${row.request_kind}`}>
									<td>{row.provider_id}</td>
									<td>{row.model ?? '–'}</td>
									<td>{row.request_kind}</td>
									<td className="number">{formatCount(row.requests)}</td>
									<td className="number">{formatCount(row.failures)}</td>
									<td className="number">{formatCompact(row.total_tokens)}</td>
									<td className="number">{formatCost(row.cost, stats.currency)}</td>
									<td className="number">{formatDuration(row.avg_time_to_first_token_ms)}</td>
									<td className="number">{formatDuration(row.avg_duration_ms)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>

			<section className="card">
				<h2>Most frequent errors</h2>
				{stats.errors.length === 0 ? (
					<p className="muted">No errors in this window.</p>
				) : (
					<div className="scroll">
						<table>
							<thead>
								<tr>
									<th>Error</th>
									<th>Detail</th>
									<th className="number">Count</th>
									<th>Last seen</th>
								</tr>
							</thead>
							<tbody>
								{stats.errors.map((row) => (
									<tr key={`${row.error_type}/${row.error_detail}`}>
										<td>{row.error_type}</td>
										<td>{row.error_detail ?? '–'}</td>
										<td className="number">{formatCount(row.requests)}</td>
										<td>{formatTime(row.last_seen_at)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</>
	);
}
