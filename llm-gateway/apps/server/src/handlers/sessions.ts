import type { RequestHandler } from 'express';
import { GatewayError, invalidRequest } from '../errors/gateway-error.ts';
import { SESSION_ID_LENGTH, type MetricsStore } from '../store/metrics.ts';
import { readWindow } from './stats.ts';

const sessionId = new RegExp(`^[0-9a-f]{${SESSION_ID_LENGTH}}$`);

export function listSessions(metrics: MetricsStore): RequestHandler {
	return (req, res) => {
		res.json({ sessions: metrics.sessions(readWindow(req).windowMs) });
	};
}

export function getSession(metrics: MetricsStore): RequestHandler {
	return (req, res) => {
		const id = String(req.params.id);
		if (!sessionId.test(id)) throw invalidRequest('Invalid session id.');
		const turns = metrics.sessionTurns(id);
		if (!turns.length) throw new GatewayError(404, 'No recorded turns for this session.', { type: 'not_found' });
		res.json({ id, turns });
	};
}
