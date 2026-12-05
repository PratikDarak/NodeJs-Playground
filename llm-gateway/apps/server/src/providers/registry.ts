import config from '../config/config.ts';
import { GatewayError } from '../errors/gateway-error.ts';
import { GeminiProvider } from './gemini/provider.ts';
import { OpenAiCompatibleProvider } from './openai/provider.ts';
import type { ChatProvider } from './provider.ts';

export type ModelEntry = {
	/** Public name that clients send. */
	id: string;
	/** Model name sent to the provider. */
	upstreamModel: string;
	provider: ChatProvider;
};

export type ModelRegistry = {
	list(): ModelEntry[];
	resolve(requested: string): ModelEntry;
};

export function createModelRegistry(entries: ModelEntry[]): ModelRegistry {
	return {
		list: () => entries,
		resolve(requested) {
			const entry = entries.find((model) => model.id === requested || model.upstreamModel === requested);
			if (!entry) {
				const available = entries.map((model) => model.id).join(', ');
				throw new GatewayError(404, `Unknown model "${requested}". Available models: ${available}.`, {
					type: 'model_not_found',
				});
			}
			return entry;
		},
	};
}

/**
 * The only place that maps public model names to providers. Upstream model names
 * come from the environment, so clients never need to know them.
 */
export function createDefaultRegistry(): ModelRegistry {
	const models: ModelEntry[] = [];

	if (config.GEMINI) {
		const { model, ...options } = config.GEMINI;
		models.push({ id: 'gemini', upstreamModel: model, provider: new GeminiProvider(options) });
	}

	if (config.OPENAI_COMPATIBLE) {
		const { model, ...options } = config.OPENAI_COMPATIBLE;
		models.push({ id: 'openai', upstreamModel: model, provider: new OpenAiCompatibleProvider(options) });
	}

	return createModelRegistry(models);
}
