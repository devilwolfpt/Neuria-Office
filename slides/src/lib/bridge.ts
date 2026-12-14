import { officeFiles, type OfficeFile, type OfficeKind } from './db.svelte';

function decodeBase64Utf8(b64: string): string {
	const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return new TextDecoder().decode(bytes);
}

export function parseHashRoute(): { id?: string; imported?: OfficeFile } {
	const rawHash = window.location.hash || '';
	const clean = rawHash.replace(/^#\/?/, '');
	if (clean.startsWith('import=')) {
		try {
			const json = decodeBase64Utf8(clean.slice('import='.length));
			const data = JSON.parse(json) as OfficeFile;
			if (data && data.id && data.kind) return { id: data.id, imported: data };
		} catch (e) {
			console.warn('Falha ao importar ficheiro do URL:', e);
		}
	}
	if (clean.startsWith('open=')) return { id: decodeURIComponent(clean.slice('open='.length)) };
	if (clean.startsWith('open/')) return { id: decodeURIComponent(clean.slice('open/'.length)) };
	const match = clean.match(/^(?:docs|sheets|slides)\/([^/?#]+)/);
	if (match) return { id: decodeURIComponent(match[1]) };
	if (clean && !clean.includes('=') && !clean.includes('/')) return { id: decodeURIComponent(clean) };
	return {};
}

export function installEditorBridge(expectedKind: OfficeKind, onOpenId: (id: string) => void): () => void {
	const handleIncoming = async (file: OfficeFile | undefined) => {
		if (!file || !file.id) return;
		if (file.kind !== expectedKind) return;
		await officeFiles.upsert(file);
		window.location.hash = `#/${file.id}`;
		onOpenId(file.id);
	};

	const onMessage = (event: MessageEvent) => {
		const msg = event.data;
		if (msg?.type === 'officify:open-file' && msg.file) {
			void handleIncoming(msg.file as OfficeFile);
		}
	};
	window.addEventListener('message', onMessage);

	let bc: BroadcastChannel | null = null;
	if (typeof BroadcastChannel !== 'undefined') {
		bc = new BroadcastChannel('officify-bridge');
		bc.onmessage = (event) => {
			if (event.data?.type === 'officify:open-file' && event.data.file) {
				void handleIncoming(event.data.file as OfficeFile);
			}
		};
		bc.postMessage({ type: 'officify:ready', kind: expectedKind });
	}

	if (window.opener) {
		try {
			window.opener.postMessage({ type: 'officify:ready', kind: expectedKind }, '*');
		} catch {}
	}

	return () => {
		window.removeEventListener('message', onMessage);
		bc?.close();
	};
}
