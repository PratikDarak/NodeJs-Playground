import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const projectRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
	// Only PORT is read from the project's .env; no secret enters the dashboard's build.
	const { PORT } = loadEnv(mode, projectRoot, 'PORT');
	// The dev server forwards API calls, so the gateway needs no CORS configuration.
	const gateway = `http://127.0.0.1:${PORT || 4000}`;

	return {
		plugins: [react()],
		server: {
			host: '127.0.0.1',
			port: 5173,
			proxy: { '/api': gateway, '/v1': gateway, '/health': gateway },
		},
	};
});
