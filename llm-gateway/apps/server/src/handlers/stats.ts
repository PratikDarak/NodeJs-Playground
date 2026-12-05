import type { Request, RequestHandler } from 'express';
import { invalidRequest } from '../errors/gateway-error.ts';
import type { MetricsStore } from '../store/metrics.ts';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Each window with the bucket size used for its time series.
const windows = new Map([
	['1h', { windowMs: HOUR_MS, bucketMs: 5 * MINUTE_MS }],
	['24h', { windowMs: DAY_MS, bucketMs: HOUR_MS }],
	['7d', { windowMs: 7 * DAY_MS, bucketMs: 6 * HOUR_MS }],
	['30d', { windowMs: 30 * DAY_MS, bucketMs: DAY_MS }],
]);

export function readWindow(req: Request): { windowMs: number; bucketMs: number } {
	const window = windows.get(String(req.query.window ?? '24h'));
	if (!window) throw invalidRequest(`Invalid window. Use ${[...windows.keys()].join(', ')}.`);
	return window;
}

export function getStats(metrics: MetricsStore, currency: string): RequestHandler {
	return (req, res) => {
		const window = readWindow(req);
		res.json({ currency, ...metrics.summary(window.windowMs, window.bucketMs) });
	};
}
