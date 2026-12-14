export const API_ORIGIN_STORAGE_KEY = 'llama-ui-api-origin';

export function getApiOrigin(): string {
	if (typeof window === 'undefined') return '';
	try {
		const params = new URLSearchParams(window.location.search);
		if (params.has('api')) {
			const val = (params.get('api') ?? '').trim();
			if (val) localStorage.setItem(API_ORIGIN_STORAGE_KEY, val);
			else localStorage.removeItem(API_ORIGIN_STORAGE_KEY);
			params.delete('api');
			const q = params.toString();
			window.history.replaceState(null, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash);
		}
		const saved = localStorage.getItem(API_ORIGIN_STORAGE_KEY);
		if (saved) return saved.replace(/\/+$/, '');
	} catch {}
	const envOrigin = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_ORIGIN || '';
	if (envOrigin) return envOrigin.replace(/\/+$/, '');
	if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
		return 'http://127.0.0.1:5174';
	}
	return '';
}

export function apiUrl(path: string): string {
	const origin = getApiOrigin();
	const clean = path.startsWith('/') ? path : '/' + path;
	return origin ? origin + clean : clean;
}

export function getChatUrl(): string {
	try {
		const saved = localStorage.getItem('neuria-chat-url');
		if (saved) return saved;
	} catch {}
	if (typeof window !== 'undefined') {
		const params = new URLSearchParams(window.location.search);
		const fromParam = params.get('chat');
		if (fromParam) {
			try { localStorage.setItem('neuria-chat-url', fromParam); } catch {}
			return fromParam;
		}
		if (window.location.pathname.includes('/editors/')) {
			return window.location.origin + '/';
		}
	}
	return 'http://127.0.0.1:5174/';
}
