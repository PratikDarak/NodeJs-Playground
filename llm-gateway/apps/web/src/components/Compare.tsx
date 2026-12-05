import { useState } from 'react';
import { UnauthorizedError, type ModelInfo } from '../api.ts';
import { streamChat, type ReplyStats } from '../chat.ts';
import { useAbort } from '../useAbort.ts';
import { Composer } from './Composer.tsx';
import { ReplyMeta } from './ReplyMeta.tsx';

type Answer = { text: string; running: boolean; stats?: ReplyStats; error?: string };

type Props = { apiKey: string; models: ModelInfo[]; onUnauthorized(): void };

export function Compare({ apiKey, models, onUnauthorized }: Props) {
	const [input, setInput] = useState('');
	const [answers, setAnswers] = useState<Record<string, Answer>>({});
	const [busy, setBusy] = useState(false);
	const abort = useAbort();

	const ask = async (model: string, prompt: string, signal: AbortSignal): Promise<void> => {
		let text = '';
		const show = (latest: Omit<Answer, 'text'>) =>
			setAnswers((previous) => ({ ...previous, [model]: { text, ...latest } }));
		show({ running: true });
		try {
			const stats = await streamChat({
				apiKey,
				model,
				signal,
				messages: [{ role: 'user', content: prompt }],
				onText(chunk) {
					text += chunk;
					show({ running: true });
				},
			});
			show({ running: false, stats });
		} catch (failure) {
			if (failure instanceof UnauthorizedError) return onUnauthorized();
			const message = failure instanceof Error ? failure.message : 'The request failed.';
			show({ running: false, error: signal.aborted ? 'Stopped.' : message });
		}
	};

	const send = async (): Promise<void> => {
		const signal = abort.start();
		setBusy(true);
		setAnswers({});
		// Side by side, so one slow or failing model does not hold back the others.
		await Promise.all(models.map((model) => ask(model.id, input, signal)));
		setBusy(false);
	};

	return (
		<section className="card">
			<h2>Compare models</h2>
			<p className="muted small">
				One prompt goes to every configured model at once, without history. Each reply uses that provider's quota.
			</p>
			{models.length < 2 && <p className="muted">Comparing needs two providers. Set both GEMINI_API_KEY and OPENAI_MODEL in .env.</p>}

			<Composer
				value={input}
				busy={busy}
				action="Compare"
				disabled={models.length < 2}
				onChange={setInput}
				onSubmit={() => void send()}
				onStop={abort.stop}
			/>

			<div className="pair answers" aria-live="polite">
				{models.map((model) => {
					const answer = answers[model.id];
					if (!answer) return null;
					return (
						<article key={model.id} className="card">
							<h2>
								{model.id} <span className="muted">{model.upstream_model}</span>
							</h2>
							{answer.text && <p className="message">{answer.text}</p>}
							{answer.running && !answer.text && <p className="muted">Waiting for the reply…</p>}
							{answer.stats && <ReplyMeta stats={answer.stats} />}
							{answer.error && <p className="banner">✕ {answer.error}</p>}
						</article>
					);
				})}
			</div>
		</section>
	);
}
