import type { RequestHandler } from 'express';
import type { Telemetry } from '../services/telemetry.ts';

export function exposeMetrics(telemetry: Telemetry): RequestHandler {
	return (_req, res) => {
		res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
		res.end(telemetry.render());
	};
}
