import { useEffect, useState } from 'react';
import { UnauthorizedError } from './api.ts';

const REFRESH_MS = 15_000;

/** Loads data now and then periodically; `key` identifies what is being loaded. */
export function usePolling<T>(key: string, load: (signal: AbortSignal) => Promise<T>, onUnauthorized: () => void) {
	const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });

	useEffect(() => {
		const controller = new AbortController();
		const run = (): void => {
			load(controller.signal).then(
				(data) => setState({ key, data }),
				(error: unknown) => {
					if (controller.signal.aborted) return;
					if (error instanceof UnauthorizedError) return onUnauthorized();
					const message = error instanceof Error ? error.message : 'Request failed.';
					setState((previous) => ({ ...previous, key, error: message }));
				},
			);
		};
		run();
		const timer = setInterval(run, REFRESH_MS);
		return () => {
			clearInterval(timer);
			controller.abort();
		};
		// `key` captures every input of `load`.
	}, [key]);

	return state;
}
