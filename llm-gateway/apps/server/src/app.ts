import express, { type Express } from 'express';
import { GatewayError } from './errors/gateway-error.ts';
import { chatCompletions } from './handlers/chat-completions.ts';
import { listModels, listProviders } from './handlers/models.ts';
import { exposeMetrics } from './handlers/prometheus.ts';
import { listRequests } from './handlers/requests.ts';
import { getSession, listSessions } from './handlers/sessions.ts';
import { getStats } from './handlers/stats.ts';
import { authenticateGateway } from './middleware/auth.ts';
import { handleErrors, notFound } from './middleware/error-handler.ts';
import { trackRequests } from './middleware/metrics.ts';
import type { ModelRegistry } from './providers/registry.ts';
import { createConversation } from './services/conversation.ts';
import type { Pricing } from './services/pricing.ts';
import { createSessionLock } from './services/session-lock.ts';
import { createTelemetry } from './services/telemetry.ts';
import type { Store } from './store/index.ts';

export type AppOptions = {
	store: Store;
	models: ModelRegistry;
	pricing: Pricing;
	apiKey: string;
	maxOutputTokens: number;
	maxInputChars: number;
	sessionLockWaitTimeoutMs: number;
	/** Folder of the built dashboard. It is served when it exists. */
	dashboardPath: string;
};

export function createApp(options: AppOptions): Express {
	const { store, models, pricing } = options;
	const telemetry = createTelemetry(pricing.currency);
	const authenticate = authenticateGateway(options.apiKey);
	const converse = createConversation({
		sessions: store.sessions,
		lock: createSessionLock(options.sessionLockWaitTimeoutMs),
		maxInputChars: options.maxInputChars,
	});

	const app = express();
	app.disable('x-powered-by');

	app.get('/health', (_req, res) => {
		res.json({ status: 'ok' });
	});
	// Prometheus text format, for scraping. The dashboard uses the JSON routes below.
	app.get('/metrics', authenticate, exposeMetrics(telemetry));
	app.get('/v1/models', authenticate, listModels(models));
	app.get('/api/providers', authenticate, listProviders(models));
	app.get('/api/stats', authenticate, getStats(store.metrics, pricing.currency));
	app.get('/api/requests', authenticate, listRequests(store.metrics));
	app.get('/api/sessions', authenticate, listSessions(store.metrics));
	app.get('/api/sessions/:id', authenticate, getSession(store.metrics));
	app.post(
		'/v1/chat/completions',
		trackRequests({ store: store.metrics, telemetry, pricing }),
		authenticate,
		express.json({ limit: '20mb' }),
		chatCompletions({ models, converse, maxOutputTokens: options.maxOutputTokens }),
	);

	// The dashboard's files hold no data, so they need no key; every API route above does.
	app.use(express.static(options.dashboardPath));
	app.get('/', (_req, _res, next) => {
		next(new GatewayError(404, 'The dashboard has not been built. Run "npm run build".', { type: 'not_found' }));
	});

	app.use(notFound);
	app.use(handleErrors);
	return app;
}
