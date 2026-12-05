import { GatewayError } from '../errors/gateway-error.ts';

export type SessionLock = (key: string) => Promise<() => void>;

/** Orders turns of the same conversation; different conversations run in parallel. */
export function createSessionLock(waitTimeoutMs: number): SessionLock {
	const tails = new Map<string, Promise<void>>();

	return async function acquire(key) {
		const previous = tails.get(key) ?? Promise.resolve();
		const { promise: current, resolve: release } = Promise.withResolvers<void>();
		// The tail waits for both, so a waiter that gives up never lets a later one jump the queue.
		const tail = previous.then(() => current);
		tails.set(key, tail);
		void tail.then(() => {
			if (tails.get(key) === tail) tails.delete(key);
		});

		let timer: ReturnType<typeof setTimeout> | undefined;
		const ready = await Promise.race([
			previous.then(() => true),
			new Promise<boolean>((resolve) => {
				timer = setTimeout(() => resolve(false), waitTimeoutMs);
			}),
		]);
		clearTimeout(timer);

		if (!ready) {
			release();
			throw new GatewayError(503, 'Timed out waiting for this conversation to finish its previous request.', {
				type: 'session_busy',
				metricType: 'session_lock_timeout',
			});
		}
		return () => release();
	};
}
