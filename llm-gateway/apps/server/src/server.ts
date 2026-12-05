import { createApp } from './app.ts';
import config from './config/config.ts';
import { createDefaultRegistry } from './providers/registry.ts';
import { loadPricing } from './services/pricing.ts';
import { openStore } from './store/index.ts';

const store = openStore(config.GATEWAY_DB_PATH);
const app = createApp({
	store,
	models: createDefaultRegistry(),
	pricing: loadPricing(config.GATEWAY_PRICING_PATH ?? './pricing.json', config.GATEWAY_PRICING_PATH !== undefined),
	apiKey: config.GATEWAY_API_KEY,
	maxOutputTokens: config.MAX_OUTPUT_TOKENS,
	maxInputChars: config.MAX_INPUT_CHARS,
	sessionLockWaitTimeoutMs: config.SESSION_LOCK_WAIT_TIMEOUT_MS,
	dashboardPath: './apps/web/dist',
});

const server = app.listen(config.PORT, '127.0.0.1', (error) => {
	if (error) throw error;
});

function shutdown(): void {
	server.close(() => {
		store.close();
		process.exit(0);
	});
	server.closeAllConnections();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
