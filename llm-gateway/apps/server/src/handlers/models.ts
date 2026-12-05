import type { RequestHandler } from 'express';
import type { ModelRegistry } from '../providers/registry.ts';

/** What the dashboard needs to describe each model. */
export function listProviders(models: ModelRegistry): RequestHandler {
	return (_req, res) => {
		res.json({
			models: models.list().map(({ id, upstreamModel, provider }) => ({
				id,
				upstream_model: upstreamModel,
				provider_id: provider.id,
				endpoint: provider.endpoint,
				keeps_history: provider.supportsContinuation,
			})),
		});
	};
}

export function listModels(models: ModelRegistry): RequestHandler {
	return (_req, res) => {
		res.json({
			object: 'list',
			data: models.list().map((model) => ({ id: model.id, object: 'model', owned_by: model.provider.id })),
		});
	};
}
