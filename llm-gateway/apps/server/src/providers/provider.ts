import type { ProviderRequest, ProviderStreamEvent } from '../types/types.ts';

export interface ChatProvider {
	readonly id: string;
	/** Host the provider is reached at, for display. Never includes credentials. */
	readonly endpoint: string;
	/** True when the provider can keep history server-side and continue from a token. */
	readonly supportsContinuation: boolean;
	/** Yields text as it arrives and ends with exactly one `completed` event. Throws ProviderError. */
	stream(request: ProviderRequest, signal: AbortSignal): AsyncGenerator<ProviderStreamEvent>;
}
