import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import type { Fingerprint } from '../services/history.ts';

export type SessionState = {
	continuationToken: string;
	/** Hashes of the conversation the provider holds. Absent on chains saved by older builds. */
	history?: Fingerprint;
};

export type SessionStore = ReturnType<typeof createSessionStore>;

// The raw client session ID is hashed and never persisted. Provider and model are
// part of the key so conversation state is never shared between them.
export function createSessionKey(providerId: string, sessionId: string, requestKind: string, model: string): string {
	return createHash('sha256')
		.update(JSON.stringify([providerId, sessionId, requestKind, model]))
		.digest('hex');
}

export function createSessionStore(database: Database.Database) {
	const select = database.prepare('SELECT interaction_id, history FROM provider_sessions WHERE session_key = ?');
	const upsert = database.prepare(`
		INSERT INTO provider_sessions (session_key, interaction_id, history, updated_at)
		VALUES (?, ?, ?, ?)
		ON CONFLICT(session_key) DO UPDATE SET
			interaction_id = excluded.interaction_id,
			history = excluded.history,
			updated_at = excluded.updated_at
	`);
	const remove = database.prepare('DELETE FROM provider_sessions WHERE session_key = ?');
	const prune = database.prepare('DELETE FROM provider_sessions WHERE updated_at < ?');

	return {
		get(sessionKey: string): SessionState | undefined {
			const row = select.get(sessionKey) as { interaction_id: string; history: string | null } | undefined;
			if (!row) return undefined;
			return {
				continuationToken: row.interaction_id,
				...(row.history ? { history: JSON.parse(row.history) as Fingerprint } : {}),
			};
		},
		save(sessionKey: string, state: SessionState): void {
			const history = state.history ? JSON.stringify(state.history) : null;
			upsert.run(sessionKey, state.continuationToken, history, Date.now());
		},
		clear(sessionKey: string): void {
			remove.run(sessionKey);
		},
		deleteOlderThan(timestamp: number): void {
			prune.run(timestamp);
		},
	};
}
