export type SseMessage = { event?: string; data: string };

function parseFrame(frame: string): SseMessage | undefined {
	let event: string | undefined;
	const data: string[] = [];

	for (const line of frame.split('\n')) {
		if (line.startsWith('event:')) {
			event = line.slice(6).trim();
		} else if (line.startsWith('data:')) {
			data.push(line.slice(5).trimStart());
		}
	}

	if (data.length === 0) return undefined;
	return event === undefined ? { data: data.join('\n') } : { event, data: data.join('\n') };
}

/** Turns a stream of raw chunks into server-sent event messages. */
export async function* readSse(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<SseMessage> {
	const decoder = new TextDecoder();
	let buffer = '';

	for await (const chunk of chunks) {
		buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, '\n');

		let boundary = buffer.indexOf('\n\n');
		while (boundary !== -1) {
			const message = parseFrame(buffer.slice(0, boundary));
			buffer = buffer.slice(boundary + 2);
			if (message) yield message;
			boundary = buffer.indexOf('\n\n');
		}
	}

	const last = parseFrame(buffer + decoder.decode());
	if (last) yield last;
}
