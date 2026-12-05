import type { FormEvent, KeyboardEvent } from 'react';

type Props = {
	value: string;
	busy: boolean;
	action: string;
	disabled?: boolean;
	onChange(value: string): void;
	onSubmit(): void;
	onStop(): void;
};

/** A prompt box: Enter sends, Shift+Enter adds a line. */
export function Composer({ value, busy, action, disabled, onChange, onSubmit, onStop }: Props) {
	const ready = !busy && !disabled && value.trim() !== '';

	const submit = (event?: FormEvent): void => {
		event?.preventDefault();
		if (ready) onSubmit();
	};
	const keyDown = (event: KeyboardEvent): void => {
		if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
	};

	return (
		<form className="composer" onSubmit={submit}>
			<textarea
				aria-label="Prompt"
				placeholder="Type a prompt. Enter sends, Shift+Enter adds a line."
				rows={3}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				onKeyDown={keyDown}
			/>
			{/* Separate keys keep one click on Stop from carrying over to the submit button that replaces it. */}
			{busy ? (
				<button key="stop" type="button" onClick={onStop}>
					Stop
				</button>
			) : (
				<button key="submit" type="submit" disabled={!ready}>
					{action}
				</button>
			)}
		</form>
	);
}
