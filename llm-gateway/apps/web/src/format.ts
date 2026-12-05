import type { Sizes } from './api.ts';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('en');

export const formatCount = (value: number): string => full.format(value);
export const formatCompact = (value: number): string => compact.format(value);

/** Single requests often cost fractions of a cent, so small amounts keep more digits. */
export function formatCost(value: number | null | undefined, currency: string): string {
	if (value === null || value === undefined) return '–';
	return new Intl.NumberFormat('en', {
		style: 'currency',
		currency,
		minimumFractionDigits: 2,
		maximumFractionDigits: value !== 0 && Math.abs(value) < 1 ? 6 : 2,
	}).format(value);
}

export function formatShare(part: number, whole: number): string {
	return whole ? `${((part / whole) * 100).toFixed(1)}%` : '–';
}

/** The conversation is whatever remains after the fixed instructions and tools. */
export function conversationChars({ fixed_chars, sent_chars, history_chars }: Sizes) {
	return { sent: sent_chars - fixed_chars, full: history_chars - fixed_chars };
}

/** Share of the conversation that did not have to be sent again. */
export function formatNotResent(sizes: Sizes): string {
	const { sent, full } = conversationChars(sizes);
	return formatShare(full - sent, full);
}

export function formatDuration(ms: number | null | undefined): string {
	if (ms === null || ms === undefined) return '–';
	return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function formatBucket(timestamp: number, bucketMs: number): string {
	const date = new Date(timestamp);
	if (bucketMs >= 24 * 60 * 60 * 1000) return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
	if (bucketMs > 60 * 60 * 1000) return date.toLocaleString([], { weekday: 'short', hour: '2-digit' });
	return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const formatTime = (timestamp: number): string =>
	new Date(timestamp).toLocaleString([], {
		month: 'short',
		day: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	});
