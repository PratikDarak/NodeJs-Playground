import dotenv from 'dotenv';
import { maxTokensFields } from '../providers/openai/request.ts';

dotenv.config();

// Every problem is collected, so one start names everything that has to be fixed.
const problems: string[] = [];

const read = (name: string): string | undefined => process.env[name]?.trim() || undefined;

function required(name: string): string {
	const value = read(name);
	if (value === undefined) problems.push(`${name} is missing.`);
	return value ?? '';
}

function optionalNumber(name: string): number | undefined {
	const value = read(name);
	if (value === undefined) return undefined;
	const number = Number(value);
	if (!Number.isInteger(number) || number < 1) problems.push(`${name} must be a positive whole number.`);
	return number;
}

function requiredNumber(name: string): number {
	required(name);
	return optionalNumber(name) ?? 0;
}

function requiredUrl(name: string): string {
	const value = required(name).replace(/\/+$/, '');
	if (value && !/^https?:\/\/./.test(value)) problems.push(`${name} must be an http or https URL.`);
	return value;
}

/** Gemini exists only when it has a key. */
function gemini() {
	const apiKey = read('GEMINI_API_KEY');
	if (!apiKey) return undefined;
	return {
		apiKey,
		baseUrl: requiredUrl('GEMINI_BASE_URL'),
		model: required('GEMINI_MODEL'),
		requestTimeoutMs: requiredNumber('GEMINI_REQUEST_TIMEOUT_MS'),
		streamIdleTimeoutMs: requiredNumber('GEMINI_STREAM_IDLE_TIMEOUT_MS'),
	};
}

/** The OpenAI-compatible provider exists only when a model is named for it. */
function openAiCompatible() {
	const model = read('OPENAI_MODEL');
	if (!model) return undefined;

	const field = read('OPENAI_MAX_TOKENS_FIELD') ?? 'max_tokens';
	const maxTokensField = maxTokensFields.find((name) => name === field);
	if (!maxTokensField) problems.push(`OPENAI_MAX_TOKENS_FIELD must be one of: ${maxTokensFields.join(', ')}.`);

	const apiKey = read('OPENAI_API_KEY');
	const maxOutputTokens = optionalNumber('OPENAI_MAX_OUTPUT_TOKENS');
	return {
		model,
		baseUrl: requiredUrl('OPENAI_BASE_URL'),
		maxTokensField: maxTokensField ?? 'max_tokens',
		requestTimeoutMs: optionalNumber('OPENAI_REQUEST_TIMEOUT_MS') ?? 120_000,
		streamIdleTimeoutMs: optionalNumber('OPENAI_STREAM_IDLE_TIMEOUT_MS') ?? 45_000,
		...(apiKey ? { apiKey } : {}),
		...(maxOutputTokens ? { maxOutputTokens } : {}),
	};
}

const gatewayApiKey = process.env.GATEWAY_API_KEY ?? 'local-gateway';
if (!gatewayApiKey.trim()) problems.push('GATEWAY_API_KEY must not be empty.');

const config = {
	GEMINI: gemini(),
	OPENAI_COMPATIBLE: openAiCompatible(),
	PORT: requiredNumber('PORT'),
	GATEWAY_API_KEY: gatewayApiKey,
	GATEWAY_DB_PATH: required('GATEWAY_DB_PATH'),
	GATEWAY_PRICING_PATH: read('GATEWAY_PRICING_PATH'),
	MAX_OUTPUT_TOKENS: requiredNumber('MAX_OUTPUT_TOKENS'),
	MAX_INPUT_CHARS: requiredNumber('MAX_INPUT_CHARS'),
	SESSION_LOCK_WAIT_TIMEOUT_MS: requiredNumber('SESSION_LOCK_WAIT_TIMEOUT_MS'),
};

if (!config.GEMINI && !config.OPENAI_COMPATIBLE) {
	problems.push('No provider is configured. Set GEMINI_API_KEY, or OPENAI_MODEL for an OpenAI-compatible one.');
}

if (problems.length) {
	throw new Error(`Invalid configuration. Check .env against .env.example:\n  - ${problems.join('\n  - ')}\n`);
}

export default config;
