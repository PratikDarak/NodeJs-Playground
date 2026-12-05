import { useState } from 'react';
import { fetchProviders, fetchStats, windows, type TimeWindow } from './api.ts';
import { Breakdowns } from './components/Breakdowns.tsx';
import { Compare } from './components/Compare.tsx';
import { KeyForm } from './components/KeyForm.tsx';
import { Models } from './components/Models.tsx';
import { Playground } from './components/Playground.tsx';
import { RequestsTable } from './components/RequestsTable.tsx';
import { Sessions } from './components/Sessions.tsx';
import { StatTiles } from './components/StatTiles.tsx';
import { TimeCharts } from './components/TimeCharts.tsx';
import { usePolling } from './usePolling.ts';

// Kept for this browser tab only, and never part of the built assets.
const STORAGE_KEY = 'gateway-api-key';

const views = ['Overview', 'Models', 'Playground', 'Compare'] as const;
type View = (typeof views)[number];

export function App() {
	const [apiKey, setApiKey] = useState(() => sessionStorage.getItem(STORAGE_KEY) ?? '');
	const [rejected, setRejected] = useState(false);

	const signIn = (key: string): void => {
		sessionStorage.setItem(STORAGE_KEY, key);
		setRejected(false);
		setApiKey(key);
	};
	const signOut = (wasRejected: boolean): void => {
		sessionStorage.removeItem(STORAGE_KEY);
		setRejected(wasRejected);
		setApiKey('');
	};

	if (!apiKey) return <KeyForm rejected={rejected} onSubmit={signIn} />;
	return <Dashboard apiKey={apiKey} onSignOut={() => signOut(false)} onUnauthorized={() => signOut(true)} />;
}

type DashboardProps = { apiKey: string; onSignOut(): void; onUnauthorized(): void };

function Dashboard({ apiKey, onSignOut, onUnauthorized }: DashboardProps) {
	const [timeWindow, setTimeWindow] = useState<TimeWindow>('24h');
	const [view, setView] = useState<View>('Overview');
	const stats = usePolling(timeWindow, (signal) => fetchStats(apiKey, timeWindow, signal), onUnauthorized);
	const providers = usePolling('providers', (signal) => fetchProviders(apiKey, signal), onUnauthorized);
	const { data } = stats;
	const error = stats.error ?? providers.error;
	const models = providers.data?.models ?? [];
	const windowed = view === 'Overview' || view === 'Models';
	const currency = data?.currency ?? 'USD';

	return (
		<main>
			<header>
				<div>
					<h1>AI Gateway</h1>
					<p className="muted">
						{data ? `Updated ${new Date(data.generated_at).toLocaleTimeString()}` : 'Loading…'} · refreshes every 15 s
					</p>
				</div>
				<div className="controls">
					{windowed && (
						<div className="segmented" role="group" aria-label="Time window">
							{windows.map((option) => (
								<button key={option} aria-pressed={option === timeWindow} onClick={() => setTimeWindow(option)}>
									{option}
								</button>
							))}
						</div>
					)}
					<button onClick={onSignOut}>Sign out</button>
				</div>
			</header>

			<nav className="segmented" aria-label="Views">
				{views.map((option) => (
					<button key={option} aria-pressed={option === view} onClick={() => setView(option)}>
						{option}
					</button>
				))}
			</nav>

			{error && (
				<p className="banner" role="alert">
					✕ {error}
				</p>
			)}

			{view === 'Overview' && (
				<>
					{data && (
						<>
							<StatTiles totals={data.totals} latency={data.latency} savings={data.chain_savings} currency={data.currency} />
							<TimeCharts stats={data} />
							<Breakdowns stats={data} />
						</>
					)}
					<Sessions apiKey={apiKey} timeWindow={timeWindow} currency={currency} onUnauthorized={onUnauthorized} />
					<RequestsTable apiKey={apiKey} currency={currency} onUnauthorized={onUnauthorized} />
				</>
			)}
			{view === 'Models' && <Models models={models} stats={stats.key === timeWindow ? data : undefined} />}

			{/* Kept mounted so that a conversation survives a visit to another view. */}
			<div hidden={view !== 'Playground'}>
				<Playground apiKey={apiKey} models={models} onUnauthorized={onUnauthorized} />
			</div>
			<div hidden={view !== 'Compare'}>
				<Compare apiKey={apiKey} models={models} onUnauthorized={onUnauthorized} />
			</div>
		</main>
	);
}
