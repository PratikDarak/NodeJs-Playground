import { Plugin } from '@opencode/plugin';

export default Plugin.define({
	id: 'gateway.no-retries',

	async setup(ctx) {
		await ctx.session.hook(
			'retry',
			(event) => {
				event.decision = { retry: false };
			},
			{ providerID: 'gateway' },
		);

		await ctx.session.hook(
			'http.request',
			(event) => {
				event.request.headers.set('x-opencode-session-id', event.sessionID);
				event.request.headers.set('x-opencode-request-kind', event.kind);
			},
			{ providerID: 'gateway' },
		);
	},
});
