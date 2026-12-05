import type { RequestHandler } from 'express';
import { invalidRequest } from '../errors/gateway-error.ts';
import type { MetricsStore, RequestOutcome, RequestPage } from '../store/metrics.ts';

const outcomes: readonly string[] = ['success', 'error', 'timeout', 'cancelled'] satisfies RequestOutcome[];
const MAX_LIMIT = 200;

/** The cursor is the position of the last row of the previous page: "<created_at>:<id>". */
function readCursor(value: string): NonNullable<RequestPage['before']> {
	const match = /^(\d+):([\w-]+)$/.exec(value);
	if (!match) throw invalidRequest('Invalid cursor.');
	return { createdAt: Number(match[1]), id: match[2]! };
}

export function listRequests(metrics: MetricsStore): RequestHandler {
	return (req, res) => {
		const limit = Number(req.query.limit ?? 50);
		if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
			throw invalidRequest(`limit must be between 1 and ${MAX_LIMIT}.`);
		}
		const outcome = req.query.outcome ? String(req.query.outcome) : undefined;
		if (outcome && !outcomes.includes(outcome)) throw invalidRequest(`outcome must be one of ${outcomes.join(', ')}.`);

		const rows = metrics.list({
			limit,
			...(outcome ? { outcome: outcome as RequestOutcome } : {}),
			...(req.query.cursor ? { before: readCursor(String(req.query.cursor)) } : {}),
		});
		const last = rows.at(-1);
		res.json({ requests: rows, next_cursor: rows.length === limit && last ? `${last.created_at}:${last.id}` : null });
	};
}
