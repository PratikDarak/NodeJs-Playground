import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Append-only: each entry upgrades the schema by one version (PRAGMA user_version).
// The first entry uses IF NOT EXISTS so databases created before migrations are adopted.
const migrations: string[] = [
	`
	CREATE TABLE IF NOT EXISTS provider_sessions (
		session_key TEXT PRIMARY KEY,
		interaction_id TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS request_metrics (
		id TEXT PRIMARY KEY,
		created_at INTEGER NOT NULL,
		provider_id TEXT NOT NULL,
		model TEXT,
		request_kind TEXT NOT NULL,
		session_hash TEXT,
		status_code INTEGER NOT NULL,
		outcome TEXT NOT NULL CHECK (outcome IN ('success', 'error', 'timeout', 'cancelled')),
		duration_ms INTEGER NOT NULL,
		time_to_first_token_ms INTEGER,
		input_tokens INTEGER,
		output_tokens INTEGER,
		total_tokens INTEGER,
		error_type TEXT
	);
	CREATE INDEX IF NOT EXISTS idx_request_metrics_created_at ON request_metrics(created_at);
	CREATE INDEX IF NOT EXISTS idx_request_metrics_provider_model ON request_metrics(provider_id, model);
	`,
	`
	ALTER TABLE request_metrics ADD COLUMN error_detail TEXT;
	ALTER TABLE request_metrics ADD COLUMN session_mode TEXT;
	ALTER TABLE request_metrics ADD COLUMN finish_reason TEXT;
	CREATE INDEX IF NOT EXISTS idx_provider_sessions_updated_at ON provider_sessions(updated_at);
	`,
	`
	ALTER TABLE provider_sessions ADD COLUMN pending_call_ids TEXT;
	ALTER TABLE request_metrics ADD COLUMN tools_offered INTEGER;
	ALTER TABLE request_metrics ADD COLUMN tool_calls INTEGER;
	ALTER TABLE request_metrics ADD COLUMN tool_names TEXT;
	`,
	`
	ALTER TABLE provider_sessions ADD COLUMN history TEXT;
	ALTER TABLE request_metrics ADD COLUMN session_reason TEXT;
	ALTER TABLE request_metrics ADD COLUMN session_detail TEXT;
	ALTER TABLE request_metrics ADD COLUMN sent_chars INTEGER;
	ALTER TABLE request_metrics ADD COLUMN history_chars INTEGER;
	ALTER TABLE request_metrics ADD COLUMN cached_tokens INTEGER;
	CREATE INDEX idx_request_metrics_session ON request_metrics(session_hash, created_at);
	`,
	`
	ALTER TABLE request_metrics ADD COLUMN fixed_chars INTEGER;
	`,
	`
	ALTER TABLE request_metrics ADD COLUMN thought_tokens INTEGER;
	ALTER TABLE request_metrics ADD COLUMN cost REAL;
	`,
];

function migrate(database: Database.Database): void {
	const current = database.pragma('user_version', { simple: true }) as number;
	if (current > migrations.length) {
		throw new Error(`Database schema v${current} is newer than this build supports (v${migrations.length}).`);
	}

	migrations.slice(current).forEach((sql, offset) => {
		database.transaction(() => {
			database.exec(sql);
			database.pragma(`user_version = ${current + offset + 1}`);
		})();
	});
}

export function openDatabase(path: string): Database.Database {
	const file = resolve(path);
	mkdirSync(dirname(file), { recursive: true });

	const database = new Database(file);
	database.pragma('journal_mode = WAL');
	database.pragma('busy_timeout = 5000');
	migrate(database);
	return database;
}
