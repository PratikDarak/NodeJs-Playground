import { useState } from 'react';
import { fetchRequests, outcomes, type Outcome, type RequestRow, type RequestsPage } from '../api.ts';
import { formatCost, formatCount, formatDuration, formatTime } from '../format.ts';
import { usePolling } from '../usePolling.ts';
import { OutcomeBadge } from './OutcomeBadge.tsx';

type Props = { apiKey: string; currency: string; onUnauthorized(): void };

export function RequestsTable({ apiKey, currency, onUnauthorized }: Props) {
	const [outcome, setOutcome] = useState<Outcome | ''>('');
	const latest = usePolling(outcome, (signal) => fetchRequests(apiKey, { outcome }, signal), onUnauthorized);
	// Once older pages are loaded the list is frozen, so rows do not shift while being read.
	const [older, setOlder] = useState<{ outcome: Outcome | ''; page: RequestsPage }>();
	const [loading, setLoading] = useState(false);
	const [loadError, setLoadError] = useState('');

	const frozen = older?.outcome === outcome ? older.page : undefined;
	const page = frozen ?? (latest.key === outcome ? latest.data : undefined);

	const loadOlder = async (current: RequestsPage, cursor: string): Promise<void> => {
		setLoading(true);
		setLoadError('');
		try {
			const next = await fetchRequests(apiKey, { outcome, cursor }, AbortSignal.timeout(10_000));
			setOlder({ outcome, page: { requests: [...current.requests, ...next.requests], next_cursor: next.next_cursor } });
		} catch (error) {
			setLoadError(error instanceof Error ? error.message : 'Could not load older requests.');
		} finally {
			setLoading(false);
		}
	};

	return (
		<section className="card">
			<div className="card-header">
				<h2>Recent requests</h2>
				<div className="controls">
					<label>
						Outcome{' '}
						<select value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome | '')}>
							<option value="">All</option>
							{outcomes.map((option) => (
								<option key={option} value={option}>
									{option}
								</option>
							))}
						</select>
					</label>
					{frozen && <button onClick={() => setOlder(undefined)}>Back to latest</button>}
				</div>
			</div>

			{!page ? (
				<p className="muted">{latest.error ?? 'Loading…'}</p>
			) : page.requests.length === 0 ? (
				<p className="muted">No requests recorded yet.</p>
			) : (
				<div className="scroll">
					<table>
						<thead>
							<tr>
								<th>Time</th>
								<th>Outcome</th>
								<th>Type</th>
								<th>Session</th>
								<th>Finish</th>
								<th className="number">First token</th>
								<th className="number">Duration</th>
								<th className="number">Tokens in / out</th>
								<th className="number">Thinking</th>
								<th className="number">Est. cost</th>
								<th>Tools called</th>
								<th>Error</th>
							</tr>
						</thead>
						<tbody>
							{page.requests.map((row) => (
								<Row key={row.id} row={row} currency={currency} />
							))}
						</tbody>
					</table>
				</div>
			)}

			{loadError && <p className="banner">✕ {loadError}</p>}
			{page?.next_cursor && (
				<button disabled={loading} onClick={() => void loadOlder(page, page.next_cursor!)}>
					{loading ? 'Loading…' : 'Load older'}
				</button>
			)}
		</section>
	);
}

const tokens = (value: number | null): string => (value === null ? '–' : formatCount(value));

function Row({ row, currency }: { row: RequestRow; currency: string }) {
	return (
		<tr>
			<td>{formatTime(row.created_at)}</td>
			<td>
				<OutcomeBadge outcome={row.outcome} /> <span className="muted">{row.status_code}</span>
			</td>
			<td>{row.request_kind}</td>
			<td>
				{row.session_mode ?? '–'} {row.session && <code>{row.session}</code>}
			</td>
			<td>{row.finish_reason ?? '–'}</td>
			<td className="number">{formatDuration(row.time_to_first_token_ms)}</td>
			<td className="number">{formatDuration(row.duration_ms)}</td>
			<td className="number">
				{tokens(row.input_tokens)} / {tokens(row.output_tokens)}
			</td>
			<td className="number">{tokens(row.thought_tokens)}</td>
			<td className="number">{formatCost(row.cost, currency)}</td>
			<td>{row.tool_names.length ? row.tool_names.join(', ') : '–'}</td>
			<td>{row.error_type ? [row.error_type, row.error_detail].filter(Boolean).join(' · ') : '–'}</td>
		</tr>
	);
}
