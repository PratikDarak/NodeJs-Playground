import { openDatabase } from './database.ts';
import { createMetricsStore, type MetricsStore } from './metrics.ts';
import { createSessionStore, type SessionStore } from './sessions.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_RETENTION_MS = 60 * DAY_MS;
const METRICS_RETENTION_MS = 90 * DAY_MS;

export type Store = {
	sessions: SessionStore;
	metrics: MetricsStore;
	close(): void;
};

/** Opens the single gateway database and owns its retention schedule. */
export function openStore(path: string): Store {
	const database = openDatabase(path);
	const sessions = createSessionStore(database);
	const metrics = createMetricsStore(database);

	const prune = (): void => {
		sessions.deleteOlderThan(Date.now() - SESSION_RETENTION_MS);
		metrics.deleteOlderThan(Date.now() - METRICS_RETENTION_MS);
	};
	prune();
	const timer = setInterval(prune, DAY_MS);
	timer.unref();

	return {
		sessions,
		metrics,
		close() {
			clearInterval(timer);
			database.close();
		},
	};
}
