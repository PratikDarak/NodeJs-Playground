import { readFileSync } from 'node:fs';
import { asRecord } from '../providers/values.ts';
import type { ProviderUsage } from '../types/types.ts';

/** Prices per million tokens, keyed by upstream model name. */
export type ModelPrice = { input: number; cachedInput: number; output: number };

export type Pricing = {
	currency: string;
	/** Undefined when the model has no price or the provider did not report enough usage. */
	estimate(model: string, usage: ProviderUsage): number | undefined;
};

const PER_MILLION = 1_000_000;

export function createPricing(currency: string, models: Map<string, ModelPrice>): Pricing {
	return {
		currency,
		estimate(model, { inputTokens, cachedTokens, outputTokens }) {
			const price = models.get(model);
			if (!price || inputTokens === undefined || outputTokens === undefined) return undefined;
			const cached = Math.min(cachedTokens ?? 0, inputTokens);
			// Thinking tokens are part of the output count and are priced with it.
			return (
				((inputTokens - cached) * price.input + cached * price.cachedInput + outputTokens * price.output) / PER_MILLION
			);
		},
	};
}

/**
 * Reads the price file. Prices are the operator's own figures, so a missing file just
 * means that no costs are estimated, unless its path was asked for explicitly.
 */
export function loadPricing(path: string, required: boolean): Pricing {
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch (error) {
		if (!required && (error as NodeJS.ErrnoException).code === 'ENOENT') return createPricing('USD', new Map());
		throw new Error(`Could not read the price file ${path}.`, { cause: error });
	}

	const invalid = (reason: string): Error => new Error(`Invalid price file ${path}: ${reason}`);
	let file: ReturnType<typeof asRecord>;
	try {
		file = asRecord(JSON.parse(text.replace(/^﻿/, '')));
	} catch {
		throw invalid('it is not valid JSON.');
	}

	const currency = file?.currency ?? 'USD';
	if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
		throw invalid('"currency" must be a three-letter code such as USD.');
	}
	const entries = asRecord(file?.models);
	if (!entries) throw invalid('"models" must be an object.');

	const models = new Map<string, ModelPrice>();
	for (const [model, value] of Object.entries(entries)) {
		const entry = asRecord(value);
		const price = (name: string, fallback?: number): number => {
			const amount = entry?.[name] ?? fallback;
			if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
				throw invalid(`"${name}" of "${model}" must be a number of zero or more.`);
			}
			return amount;
		};
		const input = price('input');
		models.set(model, { input, cachedInput: price('cachedInput', input), output: price('output') });
	}
	return createPricing(currency, models);
}
