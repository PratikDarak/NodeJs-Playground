import type { ReplyStats } from '../chat.ts';
import { formatCount, formatDuration } from '../format.ts';
import { reasonLabel, sessionModes } from '../labels.ts';

const count = (value: number | undefined): string => (value === undefined ? '–' : formatCount(value));

/** How one reply was produced. */
export function ReplyMeta({ stats }: { stats: ReplyStats }) {
	const mode = stats.sessionMode && (sessionModes[stats.sessionMode] ?? stats.sessionMode);
	const parts = [
		stats.model,
		mode && (stats.sessionReason ? `${mode}: ${reasonLabel(stats.sessionReason).toLowerCase()}` : mode),
		`first token ${formatDuration(stats.firstTokenMs)}`,
		`total ${formatDuration(stats.durationMs)}`,
		`tokens ${count(stats.inputTokens)} in (${count(stats.cachedTokens)} cached), ${count(stats.outputTokens)} out`,
		stats.finishReason === 'length' && 'cut off at the output limit',
	];
	return <p className="muted small">{parts.filter(Boolean).join(' · ')}</p>;
}
