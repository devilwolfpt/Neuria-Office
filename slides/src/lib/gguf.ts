import { apiUrl } from './api-origin';

export interface GgufModel {
	id: string;
	path: string;
	size: number;
	managed: boolean;
}
export interface GgufStatus {
	engine: boolean;
	error: string;
	loaded: string;
	models: GgufModel[];
}

async function call<T>(route: string, init?: RequestInit): Promise<T> {
	const res = await fetch(apiUrl(`/officify/gguf${route}`), init);
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(body?.error?.message ?? `Erro ${res.status}`);
	return body as T;
}
const post = (data?: unknown): RequestInit => ({
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(data ?? {})
});

export const ggufStatus = () => call<GgufStatus>('/status');
export const ggufBrowse = () => call<{ id: string }>('/browse', post());
export const ggufInstall = () => call<unknown>('/install', post());
export const ggufAdd = (path: string) => call<{ id: string }>('/add', post({ path }));
export const ggufRemove = (id: string) => call<unknown>('/remove', post({ id }));
export const formatSize = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
