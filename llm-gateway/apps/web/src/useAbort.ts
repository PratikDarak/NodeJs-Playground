import { useEffect, useRef } from 'react';

/** Hands out one abort controller at a time and cancels it when the component goes away. */
export function useAbort() {
	const current = useRef<AbortController>(undefined);
	useEffect(() => () => current.current?.abort(), []);

	return {
		start(): AbortSignal {
			current.current = new AbortController();
			return current.current.signal;
		},
		stop(): void {
			current.current?.abort();
		},
	};
}
