export const sessionModes: Record<string, string> = {
	new: 'New chain',
	continued: 'Continued',
	restarted: 'Restarted',
	reset: 'Reset',
	stateless: 'Stateless',
};

const reasons: Record<string, string> = {
	history_changed: 'Earlier message changed',
	history_shortened: 'History shortened',
	history_extended: 'Client history ran ahead',
	no_fingerprint: 'Saved by an older build',
	expired: 'Provider chain expired',
};

export const reasonLabel = (reason: string): string => reasons[reason] ?? reason;
