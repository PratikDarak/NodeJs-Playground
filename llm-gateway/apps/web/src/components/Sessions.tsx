import { useState } from 'react';
import { fetchSession, fetchSessions, type SessionTurn, type TimeWindow } from '../api.ts';
import { conversationChars, formatCompact, formatCost, formatCount, formatNotResent, formatTime } from '../format.ts';
import { reasonLabel, sessionModes } from '../labels.ts';
import { usePolling } from '../usePolling.ts';
import { OutcomeBadge } from './OutcomeBadge.tsx';

type Props = { apiKey: string; timeWindow: TimeWindow; currency: string; onUnauthorized(): void };

export function Sessions({ apiKey, timeWindow, currency, onUnauthorized }: Props) {
	const [selected, setSelected] = useState('');
	const list = usePolling(timeWindow, (signal) => fetchSessions(apiKey, timeWindow, signal), onUnauthorized);
	const sessions = list.key === timeWindow ? list.data?.sessions : undefined;

	return (
		<section className="card">
			<h2>Sessions</h2>
			{!sessions ? (
				<p className="muted">{list.error ?? 'Loading…'}</p>
			) : sessions.length === 0 ? (
				<p className="muted">No chained sessions in this window.</p>
			) : (
				<div className="scroll">
					<table>
						<thead>
							<tr>
								<th>Session</th>
								<th>Model</th>
								<th>Last turn</th>
								<th className="number">Turns</th>
								<th className="number">Continued</th>
								<th className="number">Rebuilt</th>
								<th className="number">Unsuccessful</th>
								<th className="number">Conversation not resent</th>
								<th className="number">Fixed overhead per turn</th>
								<th className="number">Tokens in / cached</th>
								<th className="number">Est. cost</th>
							</tr>
						</thead>
						<tbody>
							{sessions.map((session) => (
								<tr key={session.id} className={session.id === selected ? 'selected' : undefined}>
									<td>
										<button
											className="link"
											aria-expanded={session.id === selected}
											onClick={() => setSelected(session.id === selected ? '' : session.id)}
										>
											<code>{session.id.slice(0, 8)}</code>
										</button>
									</td>
									<td>{session.model ?? '–'}</td>
									<td>{formatTime(session.last_seen_at)}</td>
									<td className="number">{formatCount(session.turns)}</td>
									<td className="number">{formatCount(session.continued)}</td>
									<td className="number">{formatCount(session.rebuilt)}</td>
									<td className="number">{formatCount(session.unsuccessful)}</td>
									<td className="number">{formatNotResent(session)}</td>
									<td className="number">
										{session.measured_turns ? formatCompact(session.fixed_chars / session.measured_turns) : '–'}
									</td>
									<td className="number">
										{formatCount(session.input_tokens)} / {formatCount(session.cached_tokens)}
									</td>
									<td className="number">{formatCost(session.cost, currency)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{selected && (
				<Timeline key={selected} apiKey={apiKey} id={selected} currency={currency} onUnauthorized={onUnauthorized} />
			)}
		</section>
	);
}

type TimelineProps = { apiKey: string; id: string; currency: string; onUnauthorized(): void };

function Timeline({ apiKey, id, currency, onUnauthorized }: TimelineProps) {
	const session = usePolling(id, (signal) => fetchSession(apiKey, id, signal), onUnauthorized);

	return (
		<div className="timeline">
			<h2>
				Turns of <code>{id.slice(0, 8)}</code>, oldest first
			</h2>
			{!session.data ? (
				<p className="muted">{session.error ?? 'Loading…'}</p>
			) : (
				<div className="scroll">
					<table>
						<thead>
							<tr>
								<th>Time</th>
								<th>Chain</th>
								<th>Why rebuilt</th>
								<th>Outcome</th>
								<th>Conversation sent (characters)</th>
								<th className="number">Fixed overhead</th>
								<th className="number">Tokens in / cached</th>
								<th className="number">Est. cost</th>
								<th>Tools called</th>
							</tr>
						</thead>
						<tbody>
							{session.data.turns.map((turn) => (
								<Turn key={turn.id} turn={turn} currency={currency} />
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}

const count = (value: number | null): string => (value === null ? '–' : formatCount(value));

function Turn({ turn, currency }: { turn: SessionTurn; currency: string }) {
	const { fixed_chars: fixed, sent_chars: sent, history_chars: history } = turn;
	const conversation =
		fixed === null || sent === null || history === null
			? undefined
			: conversationChars({ measured_turns: 1, fixed_chars: fixed, sent_chars: sent, history_chars: history });

	return (
		<tr>
			<td>{formatTime(turn.created_at)}</td>
			<td>{sessionModes[turn.session_mode] ?? turn.session_mode}</td>
			<td>
				{turn.session_reason ? reasonLabel(turn.session_reason) : '–'}
				{turn.session_detail && <div className="muted small">{turn.session_detail}</div>}
			</td>
			<td>
				<OutcomeBadge outcome={turn.outcome} />
				{turn.error_type && <div className="muted small">{turn.error_type}</div>}
			</td>
			<td>
				{!conversation?.full ? (
					'–'
				) : (
					<>
						<span className="share" aria-hidden="true">
							<i style={{ width: `${(conversation.sent / conversation.full) * 100}%` }} />
						</span>
						{formatCount(conversation.sent)} of {formatCount(conversation.full)}
					</>
				)}
			</td>
			<td className="number">{count(fixed)}</td>
			<td className="number">
				{count(turn.input_tokens)} / {count(turn.cached_tokens)}
			</td>
			<td className="number">{formatCost(turn.cost, currency)}</td>
			<td>{turn.tool_names.length ? turn.tool_names.join(', ') : '–'}</td>
		</tr>
	);
}
