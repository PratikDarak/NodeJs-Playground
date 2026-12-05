import { useState, type FormEvent } from 'react';

export function KeyForm({ rejected, onSubmit }: { rejected: boolean; onSubmit(key: string): void }) {
	const [value, setValue] = useState('');

	const submit = (event: FormEvent): void => {
		event.preventDefault();
		if (value.trim()) onSubmit(value.trim());
	};

	return (
		<main className="key-form">
			<form className="card" onSubmit={submit}>
				<h1>AI Gateway</h1>
				<label htmlFor="key">Gateway API key</label>
				<input id="key" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
				{rejected && (
					<p className="banner" role="alert">
						✕ The gateway rejected that key.
					</p>
				)}
				<button type="submit">Open dashboard</button>
			</form>
		</main>
	);
}
