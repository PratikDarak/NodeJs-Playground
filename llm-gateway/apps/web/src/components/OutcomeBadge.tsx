import type { Outcome } from '../api.ts';

// Icon and label travel with the colour, so state never depends on colour alone.
const badges: Record<Outcome, { icon: string; label: string }> = {
	success: { icon: '✓', label: 'Success' },
	error: { icon: '✕', label: 'Error' },
	timeout: { icon: '◷', label: 'Timeout' },
	cancelled: { icon: '⊘', label: 'Cancelled' },
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
	const { icon, label } = badges[outcome];
	return (
		<span className={`badge ${outcome}`}>
			<i aria-hidden="true">{icon}</i>
			{label}
		</span>
	);
}
