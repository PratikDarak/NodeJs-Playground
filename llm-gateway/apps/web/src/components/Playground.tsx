import { useState } from 'react';
import { UnauthorizedError, type ModelInfo } from '../api.ts';
import { streamChat, type ReplyStats } from '../chat.ts';
import { useAbort } from '../useAbort.ts';
import { Composer } from './Composer.tsx';
import { ReplyMeta } from './ReplyMeta.tsx';

type Exchange = { prompt: string; reply: string; stats?: ReplyStats; stopped?: boolean };

type Props = { apiKey: string; models: ModelInfo[]; onUnauthorized(): void };

const newSessionId = (): string => `playground-${crypto.randomUUID()}`;

export function Playground({ apiKey, models, onUnauthorized }: Props) {
	const [chosen, setChosen] = useState('');
	const [sessionId, setSessionId] = useState(newSessionId);
	const [exchanges, setExchanges] = useState<Exchange[]>([]);
	const [input, setInput] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const abort = useAbort();
	const model = chosen || models[0]?.id || '';

	const send = async (): Promise<void> => {
		const prompt = input;
		const earlier = exchanges;
		const signal = abort.start();
		let reply = '';
		const show = (latest: Omit<Exchange, 'prompt' | 'reply'> = {}) =>
			setExchanges([...earlier, { prompt, reply, ...latest }]);

		setInput('');
		setError('');
		setBusy(true);
		show();
		try {
			// Like any chat client, the playground sends the whole conversation every time.
			const history = earlier.flatMap((item) => [
				{ role: 'user' as const, content: item.prompt },
				{ role: 'assistant' as const, content: item.reply },
			]);
			const stats = await streamChat({
				apiKey,
				model,
				sessionId,
				signal,
				messages: [...history, { role: 'user', content: prompt }],
				onText(text) {
					reply += text;
					show();
				},
			});
			show({ stats });
		} catch (failure) {
			if (signal.aborted && reply) {
				// A stopped reply stays in the history, as it does in most clients.
				show({ stopped: true });
			} else {
				setExchanges(earlier);
				setInput(prompt);
				if (failure instanceof UnauthorizedError) onUnauthorized();
				else if (!signal.aborted) setError(failure instanceof Error ? failure.message : 'The request failed.');
			}
		} finally {
			setBusy(false);
		}
	};

	const reset = (): void => {
		setExchanges([]);
		setSessionId(newSessionId());
		setError('');
	};

	return (
		<section className="card">
			<div className="card-header">
				<h2>Playground</h2>
				<div className="controls">
					<label>
						Model{' '}
						<select value={model} disabled={busy} onChange={(event) => setChosen(event.target.value)}>
							{models.map((option) => (
								<option key={option.id} value={option.id}>
									{option.id} ({option.upstream_model})
								</option>
							))}
						</select>
					</label>
					<button disabled={busy || !exchanges.length} onClick={() => setExchanges(exchanges.slice(0, -1))}>
						Undo last
					</button>
					<button disabled={busy || !exchanges.length} onClick={reset}>
						New conversation
					</button>
				</div>
			</div>
			<p className="muted small">
				Requests go through the gateway and use your provider quota. Change the model or undo mid-conversation to see how
				the gateway handles history. The conversation is not saved.
			</p>

			<ol className="chat" aria-live="polite">
				{exchanges.map((item, index) => (
					<li key={index}>
						<p className="message prompt">{item.prompt}</p>
						<p className="message">{item.reply || <span className="muted">Waiting for the reply…</span>}</p>
						{item.stats && <ReplyMeta stats={item.stats} />}
						{item.stopped && <p className="muted small">Stopped before the reply completed.</p>}
					</li>
				))}
			</ol>

			{error && (
				<p className="banner" role="alert">
					✕ {error}
				</p>
			)}
			<Composer
				value={input}
				busy={busy}
				action="Send"
				disabled={!model}
				onChange={setInput}
				onSubmit={() => void send()}
				onStop={abort.stop}
			/>
		</section>
	);
}
