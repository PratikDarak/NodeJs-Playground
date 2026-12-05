import type { ReactElement } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Stats } from '../api.ts';
import { formatBucket, formatCompact, formatCount, formatDuration } from '../format.ts';

type Series = { key: string; label: string; color: string };
type Point = { time: number } & Record<string, number | null>;

const requestSeries: Series[] = [
	{ key: 'successes', label: 'Succeeded', color: 'var(--good)' },
	{ key: 'failures', label: 'Failed or timed out', color: 'var(--critical)' },
	{ key: 'cancellations', label: 'Cancelled', color: 'var(--warning)' },
];
const tokenSeries: Series[] = [
	{ key: 'input_tokens', label: 'Input', color: 'var(--series-1)' },
	{ key: 'output_tokens', label: 'Output', color: 'var(--series-2)' },
];
const latencySeries: Series[] = [
	{ key: 'avg_time_to_first_token_ms', label: 'First token', color: 'var(--series-1)' },
	{ key: 'avg_duration_ms', label: 'Full response', color: 'var(--series-2)' },
];

/** The API omits empty buckets; add them so that time runs evenly along the axis. */
function toTimeline(stats: Stats): Point[] {
	const { bucket_ms: bucket, window_ms: span } = stats;
	const end = Math.floor(Date.parse(stats.generated_at) / bucket) * bucket;
	const found = new Map(stats.over_time.map((row) => [row.bucket_start, row]));
	const count = Math.round(span / bucket) + 1;

	return Array.from({ length: count }, (_, index) => {
		const time = end - (count - 1 - index) * bucket;
		const row = found.get(time);
		return {
			time,
			successes: row?.successes ?? 0,
			failures: row?.failures ?? 0,
			cancellations: row?.cancellations ?? 0,
			input_tokens: row?.input_tokens ?? 0,
			output_tokens: row?.output_tokens ?? 0,
			avg_duration_ms: row?.avg_duration_ms ?? null,
			avg_time_to_first_token_ms: row?.avg_time_to_first_token_ms ?? null,
		};
	});
}

export function TimeCharts({ stats }: { stats: Stats }) {
	const data = toTimeline(stats);
	const label = (time: unknown): string => formatBucket(Number(time), stats.bucket_ms);

	const axes = (formatTick: (value: number) => string, formatValue: (value: number) => string) => (
		<>
			<CartesianGrid vertical={false} stroke="var(--grid)" />
			<XAxis dataKey="time" tickFormatter={label} stroke="var(--axis)" tick={{ fill: 'var(--muted)' }} minTickGap={32} />
			<YAxis
				tickFormatter={formatTick}
				allowDecimals={false}
				axisLine={false}
				tickLine={false}
				tick={{ fill: 'var(--muted)' }}
				width={56}
			/>
			<Tooltip
				labelFormatter={label}
				formatter={(value) => formatValue(Number(value))}
				contentStyle={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
				itemStyle={{ color: 'var(--text)' }}
				cursor={{ fill: 'var(--grid)', fillOpacity: 0.4 }}
			/>
		</>
	);

	const stackedBars = (series: Series[], formatTick: (value: number) => string) => (
		<BarChart data={data}>
			{axes(formatTick, formatCount)}
			{series.map((item) => (
				<Bar
					key={item.key}
					dataKey={item.key}
					name={item.label}
					fill={item.color}
					stackId="all"
					maxBarSize={24}
					isAnimationActive={false}
				/>
			))}
		</BarChart>
	);

	const shared = { data, label };
	return (
		<section className="charts">
			<ChartCard title="Requests" series={requestSeries} format={formatCount} {...shared}>
				{stackedBars(requestSeries, formatCount)}
			</ChartCard>
			<ChartCard title="Tokens" series={tokenSeries} format={formatCount} {...shared}>
				{stackedBars(tokenSeries, formatCompact)}
			</ChartCard>
			<ChartCard title="Average latency" series={latencySeries} format={formatDuration} {...shared}>
				<LineChart data={data}>
					{axes(formatDuration, formatDuration)}
					{latencySeries.map((item) => (
						<Line
							key={item.key}
							dataKey={item.key}
							name={item.label}
							stroke={item.color}
							strokeWidth={2}
							dot={{ r: 4, fill: item.color, stroke: 'var(--surface)', strokeWidth: 2 }}
							connectNulls
							isAnimationActive={false}
						/>
					))}
				</LineChart>
			</ChartCard>
		</section>
	);
}

type ChartCardProps = {
	title: string;
	series: Series[];
	data: Point[];
	label(time: number): string;
	format(value: number): string;
	children: ReactElement;
};

function ChartCard({ title, series, data, label, format, children }: ChartCardProps) {
	const filled = data.filter((point) => series.some((item) => point[item.key]));

	return (
		<div className="card">
			<h2>{title}</h2>
			<ul className="legend">
				{series.map((item) => (
					<li key={item.key}>
						<i style={{ background: item.color }} />
						{item.label}
					</li>
				))}
			</ul>
			<ResponsiveContainer width="100%" height={220}>
				{children}
			</ResponsiveContainer>
			<details>
				<summary>Show as table</summary>
				<div className="scroll">
					<table>
						<thead>
							<tr>
								<th>Time</th>
								{series.map((item) => (
									<th key={item.key} className="number">
										{item.label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{filled.map((point) => (
								<tr key={point.time}>
									<td>{label(point.time)}</td>
									{series.map((item) => {
										const value = point[item.key];
										return (
											<td key={item.key} className="number">
												{value === null || value === undefined ? '–' : format(value)}
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</details>
		</div>
	);
}
