import { apiUrl } from './api-origin';

const MODEL_KEY = 'Officify.model';

function headers(): Record<string, string> {
	let key = '';
	try {
		key = localStorage.getItem('neuria-api-key') ?? '';
	} catch {}
	return { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) };
}

export async function listModels(): Promise<string[]> {
	const res = await fetch(apiUrl('/v1/models'), { headers: headers() });
	if (!res.ok) throw new Error(`Não foi possível obter os modelos (${res.status})`);
	const json = await res.json();
	return (json.data ?? json.models ?? []).map((m: { id?: string; name?: string }) => m.id ?? m.name);
}

export const savedModel = () => localStorage.getItem(MODEL_KEY) ?? '';
export const saveModel = (m: string) => localStorage.setItem(MODEL_KEY, m);

export interface ChatMsg {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export async function* streamChat(model: string, messages: ChatMsg[], signal?: AbortSignal, temperature?: number) {
	const res = await fetch(apiUrl('/v1/chat/completions'), {
		method: 'POST',
		signal,
		headers: headers(),
		body: JSON.stringify({ model, messages, stream: true, ...(temperature === undefined ? {} : { temperature }) })
	});
	if (!res.ok || !res.body) {
		const body = await res.json().catch(() => null);
		throw new Error(body?.error?.message ?? `O modelo respondeu com o erro ${res.status}`);
	}

	const reader = res.body.getReader();
	const dec = new TextDecoder();
	let buf = '';
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return;
		buf += dec.decode(value, { stream: true });
		const lines = buf.split('\n');
		buf = lines.pop() ?? '';
		for (const line of lines) {
			const t = line.trim();
			if (!t.startsWith('data:')) continue;
			const data = t.slice(5).trim();
			if (data === '[DONE]') return;
			try {
				const parsed = JSON.parse(data);
				if (parsed.x_neuria?.replace !== undefined) {
					continue;
				}
				const piece = parsed.choices?.[0]?.delta?.content;
				if (piece) yield piece as string;
			} catch {}
		}
	}
}


export interface CopilotResponse {
	type: 'done' | 'error';
	text?: string;
	error?: string;
	conversationId?: string;
}

export async function copilotChat(
	message: string,
	conversationId?: string,
	signal?: AbortSignal
): Promise<CopilotResponse> {
	const res = await fetch('https://area-way-search.netlify.app/api/office-copilot', {
		method: 'POST',
		signal,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ message, ...(conversationId ? { conversationId } : {}) })
	});
	const body = await res.json().catch(() => null);
	if (!res.ok) throw new Error(body?.error || `Nao foi possivel ligar ao Copilot (${res.status})`);
	if (!body || (body.type !== 'done' && body.type !== 'error')) throw new Error('O Copilot respondeu num formato inesperado.');
	if (body.type === 'error') throw new Error(body.error || 'O Copilot encontrou um erro.');
	return body as CopilotResponse;
}

export const stripThinking = (s: string) => s.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');

export function mdToHtml(md: string): string {
	const out: string[] = [];
	let list: 'ul' | 'ol' | null = null;
	const close = () => {
		if (list) out.push(`</${list}>`);
		list = null;
	};
	for (const raw of md.replace(/```[a-z]*\n?/g, '').split('\n')) {
		const l = raw.trim();
		let m;
		if (!l) close();
		else if ((m = l.match(/^(#{1,3})\s+(.*)/))) {
			close();
			out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
		} else if ((m = l.match(/^[-*]\s+(.*)/))) {
			if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; }
			out.push(`<li>${inline(m[1])}</li>`);
		} else if ((m = l.match(/^\d+[.)]\s+(.*)/))) {
			if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; }
			out.push(`<li>${inline(m[1])}</li>`);
		} else {
			close();
			out.push(`<p>${inline(l)}</p>`);
		}
	}
	close();
	return out.join('');
}
