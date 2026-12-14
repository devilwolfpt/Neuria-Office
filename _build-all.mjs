import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_OFFICIFY = path.join(ROOT, 'officify-continuado/src/lib/officify');
const SRC_ICONS = path.join(ROOT, 'officify-continuado/static/officify');
const SRC_CSS = path.join(ROOT, 'officify-continuado/src/app.css');

function copyDir(from, to) {
	fs.mkdirSync(to, { recursive: true });
	for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
		const src = path.join(from, entry.name);
		const dst = path.join(to, entry.name);
		if (entry.isDirectory()) copyDir(src, dst);
		else fs.copyFileSync(src, dst);
	}
}

function writeFile(filePath, content) {
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	fs.writeFileSync(filePath, content, 'utf8');
}

const COMMON_API_ORIGIN_TS = `export const API_ORIGIN_STORAGE_KEY = 'llama-ui-api-origin';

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
		if (saved) return saved.replace(/\\/+$/, '');
	} catch {}
	const envOrigin = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_ORIGIN || '';
	if (envOrigin) return envOrigin.replace(/\\/+$/, '');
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
`;

const COMMON_AI_TS = `import { apiUrl } from './api-origin';

const MODEL_KEY = 'Officify.model';

function headers(): Record<string, string> {
	let key = '';
	try {
		key = localStorage.getItem('neuria-api-key') ?? '';
	} catch {}
	return { 'Content-Type': 'application/json', ...(key ? { Authorization: \`Bearer \${key}\` } : {}) };
}

export async function listModels(): Promise<string[]> {
	const res = await fetch(apiUrl('/v1/models'), { headers: headers() });
	if (!res.ok) throw new Error(\`Não foi possível obter os modelos (\${res.status})\`);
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
		throw new Error(body?.error?.message ?? \`O modelo respondeu com o erro \${res.status}\`);
	}
	const reader = res.body.getReader();
	const dec = new TextDecoder();
	let buf = '';
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return;
		buf += dec.decode(value, { stream: true });
		const lines = buf.split('\\n');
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

export const stripThinking = (s: string) => s.replace(/<think>[\\s\\S]*?(<\\/think>|$)/g, '').trim();

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s: string) => esc(s).replace(/\\*\\*(.+?)\\*\\*/g, '<b>$1</b>').replace(/\\*(.+?)\\*/g, '<i>$1</i>');

export function mdToHtml(md: string): string {
	const out: string[] = [];
	let list: 'ul' | 'ol' | null = null;
	const close = () => {
		if (list) out.push(\`</\${list}>\`);
		list = null;
	};
	for (const raw of md.replace(/\`\`\`[a-z]*\\n?/g, '').split('\\n')) {
		const l = raw.trim();
		let m;
		if (!l) close();
		else if ((m = l.match(/^(#{1,3})\\s+(.*)/))) {
			close();
			out.push(\`<h\${m[1].length}>\${inline(m[2])}</h\${m[1].length}>\`);
		} else if ((m = l.match(/^[-*]\\s+(.*)/))) {
			if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; }
			out.push(\`<li>\${inline(m[1])}</li>\`);
		} else if ((m = l.match(/^\\d+[.)]\\s+(.*)/))) {
			if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; }
			out.push(\`<li>\${inline(m[1])}</li>\`);
		} else {
			close();
			out.push(\`<p>\${inline(l)}</p>\`);
		}
	}
	close();
	return out.join('');
}
`;

const COMMON_GGUF_TS = `import { apiUrl } from './api-origin';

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
	const res = await fetch(apiUrl(\`/officify/gguf\${route}\`), init);
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(body?.error?.message ?? \`Erro \${res.status}\`);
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
export const formatSize = (bytes: number) => \`\${(bytes / 1024 ** 3).toFixed(1)} GB\`;
`;

const COMMON_DB_TS = `import Dexie, { type EntityTable } from 'dexie';

export type OfficeKind = 'doc' | 'sheet' | 'slides';

export interface OfficeFile {
	id: string;
	kind: OfficeKind;
	title: string;
	content: unknown;
	created: number;
	modified: number;
}

export interface SheetContent {
	cells: Record<string, string>;
}
export interface Slide {
	title: string;
	bullets: string[];
}
export interface SlidesContent {
	slides: Slide[];
}

export const KINDS: Record<
	OfficeKind,
	{ label: string; newLabel: string; icon: string; color: string; ext: string }
> = {
	doc: {
		label: 'Documento',
		newLabel: 'Novo documento',
		icon: './officify/doc.png',
		color: '#00a2e8',
		ext: 'docx'
	},
	sheet: {
		label: 'Folha de cálculo',
		newLabel: 'Nova folha de cálculo',
		icon: './officify/sheet.png',
		color: '#22b14c',
		ext: 'xlsx'
	},
	slides: {
		label: 'Apresentação',
		newLabel: 'Nova apresentação',
		icon: './officify/slides.png',
		color: '#ff7f27',
		ext: 'pptx'
	}
};

class OfficifyDb extends Dexie {
	files!: EntityTable<OfficeFile, 'id'>;
	constructor() {
		super('Officify');
		this.version(1).stores({ files: 'id,kind,modified' });
	}
}
const db = new OfficifyDb();

function defaultContent(kind: OfficeKind): unknown {
	if (kind === 'doc') return '<h1>Documento sem título</h1><p><br></p>';
	if (kind === 'sheet') return { cells: {} } satisfies SheetContent;
	return {
		slides: [{ title: 'Título da apresentação', bullets: ['Subtítulo'] }]
	} satisfies SlidesContent;
}

class OfficeFiles {
	list = $state<OfficeFile[]>([]);
	loaded = $state(false);

	async refresh() {
		this.list = await db.files.orderBy('modified').reverse().toArray();
		this.loaded = true;
	}
	async create(kind: OfficeKind, title?: string, content?: unknown) {
		const now = Date.now();
		const file: OfficeFile = {
			id: crypto.randomUUID(),
			kind,
			title: title ?? \`\${KINDS[kind].label} sem título\`,
			content: content ?? defaultContent(kind),
			created: now,
			modified: now
		};
		await db.files.add(file);
		await this.refresh();
		return file;
	}
	async upsert(file: OfficeFile) {
		await db.files.put(file);
		await this.refresh();
		return file;
	}
	get(id: string) {
		return db.files.get(id);
	}
	async save(id: string, patch: Partial<Pick<OfficeFile, 'title' | 'content'>>) {
		await db.files.update(id, { ...patch, modified: Date.now() });
		await this.refresh();
	}
	async remove(id: string) {
		await db.files.delete(id);
		await this.refresh();
	}
	async exportAll() {
		return JSON.stringify({ app: 'Officify', version: 1, files: await db.files.toArray() });
	}
	async importAll(json: string) {
		const data = JSON.parse(json);
		if (data?.app !== 'Officify' || !Array.isArray(data.files)) throw new Error('Ficheiro de cópia inválido');
		await db.files.bulkPut(data.files);
		await this.refresh();
		return data.files.length as number;
	}
}

export const officeFiles = new OfficeFiles();

export function openPath(f: Pick<OfficeFile, 'kind' | 'id'>) {
	return \`#/\${f.id}\`;
}

export function formatDate(ts: number) {
	return new Date(ts).toLocaleDateString('pt-PT', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric'
	});
}
`;

const COMMON_BRIDGE_TS = `import { officeFiles, type OfficeFile, type OfficeKind } from './db.svelte';

function decodeBase64Utf8(b64: string): string {
	const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return new TextDecoder().decode(bytes);
}

export function parseHashRoute(): { id?: string; imported?: OfficeFile } {
	const rawHash = window.location.hash || '';
	const clean = rawHash.replace(/^#\\/?/, '');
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
	const match = clean.match(/^(?:docs|sheets|slides)\\/([^/?#]+)/);
	if (match) return { id: decodeURIComponent(match[1]) };
	if (clean && !clean.includes('=') && !clean.includes('/')) return { id: decodeURIComponent(clean) };
	return {};
}

export function installEditorBridge(expectedKind: OfficeKind, onOpenId: (id: string) => void): () => void {
	const handleIncoming = async (file: OfficeFile | undefined) => {
		if (!file || !file.id) return;
		if (file.kind !== expectedKind) return;
		await officeFiles.upsert(file);
		window.location.hash = \`#/\${file.id}\`;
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
`;

const PAGES_YML = `name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm install
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
`;

const EDITOR_APP_SVELTE = (kind, appTitle) => `<script lang="ts">
	import { onMount } from 'svelte';
	import { ArrowLeft, MessageSquare, Moon, Plus, Sun, Trash2 } from '@lucide/svelte';
	import { getChatUrl } from './lib/api-origin';
	import { installEditorBridge, parseHashRoute } from './lib/bridge';
	import { KINDS, formatDate, officeFiles, type OfficeFile, type OfficeKind } from './lib/db.svelte';
	import { downloadFile, fromStored } from './lib/formats';
	${kind === 'doc' ? "import DocEditor from './lib/DocEditor.svelte';" : ''}
	${kind === 'sheet' ? "import SheetEditor from './lib/SheetEditor.svelte';" : ''}
	${kind === 'slides' ? "import SlidesEditor from './lib/SlidesEditor.svelte';" : ''}

	const KIND: OfficeKind = '${kind}';
	const meta = KINDS[KIND];

	let activeId = $state<string | null>(null);
	let file = $state<OfficeFile | null | undefined>(undefined);
	let title = $state('');
	let saved = $state(true);
	let dark = $state(true);
	let timer: ReturnType<typeof setTimeout>;

	function applyTheme(isDark: boolean) {
		dark = isDark;
		document.documentElement.classList.toggle('dark', isDark);
		try { localStorage.setItem('neuria-theme', isDark ? 'dark' : 'light'); } catch {}
	}

	async function syncFromHash() {
		const { id, imported } = parseHashRoute();
		if (imported && imported.kind === KIND) {
			await officeFiles.upsert(imported);
			window.location.hash = \`#/\${imported.id}\`;
			activeId = imported.id;
			return;
		}
		activeId = id ?? null;
	}

	$effect(() => {
		const id = activeId;
		if (!id) {
			file = undefined;
			return;
		}
		file = undefined;
		officeFiles.get(id).then((f) => {
			file = f && f.kind === KIND ? f : null;
			title = f?.title ?? '';
		});
	});

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('neuria-theme');
			applyTheme(savedTheme ? savedTheme === 'dark' : true);
		} catch {
			applyTheme(true);
		}
		void officeFiles.refresh();
		void syncFromHash();

		const onHash = () => void syncFromHash();
		window.addEventListener('hashchange', onHash);
		const stopBridge = installEditorBridge(KIND, (id) => {
			activeId = id;
		});
		return () => {
			window.removeEventListener('hashchange', onHash);
			stopBridge();
		};
	});

	function save(patch: { title?: string; content?: unknown }) {
		saved = false;
		clearTimeout(timer);
		timer = setTimeout(async () => {
			if (file) await officeFiles.save(file.id, patch);
			saved = true;
		}, 350);
	}
	const setContent = (content: unknown) => {
		if (!file) return;
		file.content = content;
		save({ content });
	};
	const setTitle = (t: string) => {
		title = t;
		save({ title: t });
	};
	const exportFile = () => {
		if (file) downloadFile(title, fromStored(KIND, title, file.content));
	};
	async function createNew() {
		const created = await officeFiles.create(KIND);
		window.location.hash = \`#/\${created.id}\`;
		activeId = created.id;
	}

	const files = $derived(officeFiles.list.filter((f) => f.kind === KIND));
</script>

<svelte:head><title>{activeId && title ? \`\${title} · \${appTitle}\` : '${appTitle}'}</title></svelte:head>

{#if activeId}
	{#if file === null}
		<main class="mx-auto max-w-xl p-10 text-center">
			<p class="mb-4 text-muted-foreground">Este ficheiro não foi encontrado neste browser.</p>
			<a class="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm hover:bg-accent" href="#/">
				<ArrowLeft class="size-4" /> Voltar aos {meta.label}s
			</a>
		</main>
	{:else if file}
		{#key file.id}
			${
				kind === 'slides'
					? `<SlidesEditor content={file.content} {title} {saved} ontitle={setTitle} onchange={setContent} onexport={exportFile} />`
					: `<div class="flex h-dvh flex-col bg-background text-foreground">
				<header class="flex items-center gap-3 border-b border-border bg-card/60 px-4 py-2 backdrop-blur-md">
					<a href="#/" aria-label="Voltar" class="rounded-lg p-1.5 hover:bg-accent"><ArrowLeft class="size-4" /></a>
					<img src={meta.icon} alt="" class="size-7 object-contain" />
					<input class="min-w-0 flex-1 bg-transparent text-base font-medium outline-none" aria-label="Título" value={title} oninput={(e) => setTitle(e.currentTarget.value)} />
					<span class="text-xs text-muted-foreground">{saved ? 'Guardado' : 'A guardar…'}</span>
					<button class="rounded-lg border border-border px-3 py-1 text-sm hover:bg-accent" onclick={exportFile}>Exportar .{meta.ext}</button>
					<a href={getChatUrl()} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1 text-sm hover:bg-accent">
						<MessageSquare class="size-3.5" /> Chat IA
					</a>
					<button class="rounded-lg p-1.5 hover:bg-accent" aria-label="Alternar tema" onclick={() => applyTheme(!dark)}>
						{#if dark}<Sun class="size-4" />{:else}<Moon class="size-4" />{/if}
					</button>
				</header>
				${
					kind === 'doc'
						? `<DocEditor content={file.content as string} onchange={setContent} />`
						: `<SheetEditor content={file.content as never} onchange={setContent} />`
				}
			</div>`
			}
		{/key}
	{/if}
{:else}
	<div class="min-h-dvh bg-background text-foreground">
		<header class="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
			<div class="flex items-center gap-3">
				<img src={meta.icon} alt="" class="size-9 object-contain" />
				<div>
					<h1 class="text-xl font-semibold tracking-tight">${appTitle}</h1>
					<p class="text-xs text-muted-foreground">Editor independente compatível com GitHub Pages</p>
				</div>
			</div>
			<div class="flex items-center gap-2">
				<a href={getChatUrl()} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-sm hover:bg-accent">
					<MessageSquare class="size-4" /> Abrir Neuria IA
				</a>
				<button class="rounded-xl border border-border p-2 hover:bg-accent" aria-label="Alternar tema" onclick={() => applyTheme(!dark)}>
					{#if dark}<Sun class="size-4" />{:else}<Moon class="size-4" />{/if}
				</button>
			</div>
		</header>

		<main class="mx-auto max-w-5xl px-6 pb-16">
			<button
				class="group relative mb-8 flex w-full max-w-xs flex-col items-start gap-5 overflow-hidden rounded-2xl border border-border bg-muted/30 p-5 text-left transition hover:bg-muted/60"
				onclick={createNew}
			>
				<span class="absolute inset-x-0 top-0 h-0.5 opacity-80" style="background:{meta.color}"></span>
				<img src={meta.icon} alt="" class="h-12 w-20 object-contain object-left" />
				<span class="flex w-full items-center justify-between">
					<span class="font-medium">{meta.newLabel}</span>
					<Plus class="size-5 text-muted-foreground transition group-hover:text-foreground" />
				</span>
			</button>

			<h2 class="mb-3 text-sm font-medium text-muted-foreground">Os teus {meta.label.toLowerCase()}s</h2>
			{#if officeFiles.loaded && !files.length}
				<p class="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">
					Ainda não tens ficheiros guardados aqui. Cria um novo acima ou gera um a partir da Neuria IA.
				</p>
			{:else}
				<ul class="overflow-hidden rounded-2xl border border-border">
					{#each files as f (f.id)}
						<li class="group flex items-center gap-4 border-b border-border px-4 py-3 last:border-b-0 hover:bg-muted/40">
							<img src={meta.icon} alt={meta.label} class="h-8 w-10 shrink-0 object-contain" />
							<a href="#/{f.id}" class="min-w-0 flex-1 truncate font-medium">{f.title}</a>
							<span class="text-sm text-muted-foreground">{formatDate(f.modified)}</span>
							<button
								class="rounded-lg p-2 text-muted-foreground opacity-60 transition hover:text-destructive group-hover:opacity-100"
								aria-label="Apagar {f.title}"
								onclick={() => confirm(\`Apagar "\${f.title}"?\`) && officeFiles.remove(f.id)}
							>
								<Trash2 class="size-4" />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</main>
	</div>
{/if}
`;

const WORKSPACE_APP_SVELTE = `<script lang="ts">
	import { onMount } from 'svelte';
	import { ExternalLink, MessageSquare, Moon, Plus, Sun, Trash2 } from '@lucide/svelte';
	import { getChatUrl } from './lib/api-origin';
	import { KINDS, formatDate, officeFiles, type OfficeFile, type OfficeKind } from './lib/db.svelte';

	let dark = $state(true);

	function applyTheme(isDark: boolean) {
		dark = isDark;
		document.documentElement.classList.toggle('dark', isDark);
		try { localStorage.setItem('neuria-theme', isDark ? 'dark' : 'light'); } catch {}
	}

	function editorUrl(kind: OfficeKind, id?: string): string {
		const slug = kind === 'doc' ? 'docs' : kind === 'sheet' ? 'sheets' : 'slides';
		let base = '';
		try {
			base = localStorage.getItem(\`neuria-editor-url-\${slug}\`) || '';
		} catch {}
		if (!base) {
			base = window.location.pathname.includes('/editors/')
				? \`\${window.location.origin}/editors/\${slug}/\`
				: \`../\${slug}/\`;
		}
		return id ? \`\${base}#/\${id}\` : base;
	}

	async function createInNewTab(kind: OfficeKind) {
		const file = await officeFiles.create(kind);
		window.open(editorUrl(kind, file.id), '_blank', 'noopener');
	}

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('neuria-theme');
			applyTheme(savedTheme ? savedTheme === 'dark' : true);
		} catch {
			applyTheme(true);
		}
		void officeFiles.refresh();
	});
</script>

<svelte:head><title>Officify Workspace</title></svelte:head>

<div class="min-h-dvh bg-background text-foreground">
	<header class="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">Officify Workspace</h1>
			<p class="text-xs text-muted-foreground">Cada editor abre na sua própria página separada</p>
		</div>
		<div class="flex items-center gap-2">
			<a href={getChatUrl()} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-sm hover:bg-accent">
				<MessageSquare class="size-4" /> Abrir Neuria IA
			</a>
			<button class="rounded-xl border border-border p-2 hover:bg-accent" aria-label="Alternar tema" onclick={() => applyTheme(!dark)}>
				{#if dark}<Sun class="size-4" />{:else}<Moon class="size-4" />{/if}
			</button>
		</div>
	</header>

	<main class="mx-auto max-w-5xl px-6 pb-20">
		<section class="mb-10 grid gap-4 sm:grid-cols-3">
			{#each Object.entries(KINDS) as [k, v] (k)}
				<button
					class="group relative flex flex-col items-start gap-6 overflow-hidden rounded-2xl border border-border bg-muted/30 p-5 text-left transition hover:bg-muted/60"
					onclick={() => createInNewTab(k as OfficeKind)}
				>
					<span class="absolute inset-x-0 top-0 h-0.5 opacity-80" style="background:{v.color}"></span>
					<img src={v.icon} alt="" class="h-14 w-24 object-contain object-left" />
					<span class="flex w-full items-center justify-between">
						<span class="font-medium">{v.newLabel}</span>
						<Plus class="size-5 text-muted-foreground transition group-hover:text-foreground" />
					</span>
				</button>
			{/each}
		</section>

		<h2 class="mb-3 text-sm font-medium text-muted-foreground">Ficheiros recentes</h2>
		{#if officeFiles.loaded && !officeFiles.list.length}
			<p class="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">
				Ainda não tens ficheiros. Cria um acima para abrir o editor correspondente numa nova aba.
			</p>
		{:else}
			<ul class="overflow-hidden rounded-2xl border border-border">
				{#each officeFiles.list as f (f.id)}
					<li class="group flex items-center gap-4 border-b border-border px-4 py-3 last:border-b-0 hover:bg-muted/40">
						<img src={KINDS[f.kind].icon} alt={KINDS[f.kind].label} class="h-9 w-12 shrink-0 object-contain" />
						<a href={editorUrl(f.kind, f.id)} target="_blank" rel="noopener" class="flex min-w-0 flex-1 items-center gap-2 font-medium hover:underline">
							<span class="truncate">{f.title}</span>
							<ExternalLink class="size-3.5 shrink-0 text-muted-foreground" />
						</a>
						<span class="hidden text-sm text-muted-foreground sm:block">{KINDS[f.kind].label}</span>
						<span class="w-24 text-right text-sm text-muted-foreground">{formatDate(f.modified)}</span>
						<button
							class="rounded-lg p-2 text-muted-foreground opacity-60 transition hover:text-destructive group-hover:opacity-100"
							aria-label="Apagar {f.title}"
							onclick={() => confirm(\`Apagar "\${f.title}"?\`) && officeFiles.remove(f.id)}
						>
							<Trash2 class="size-4" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</main>
</div>
`;

const APPS = [
	{ slug: 'docs', kind: 'doc', title: 'Officify Docs', icon: 'doc.png' },
	{ slug: 'sheets', kind: 'sheet', title: 'Officify Sheets', icon: 'sheet.png' },
	{ slug: 'slides', kind: 'slides', title: 'Officify Slides', icon: 'slides.png' },
	{ slug: 'workspace', kind: null, title: 'Officify Workspace', icon: null }
];

for (const app of APPS) {
	const dir = path.join(__dirname, app.slug);
	const src = path.join(dir, 'src');
	const lib = path.join(src, 'lib');
	fs.mkdirSync(lib, { recursive: true });

	// Package + Vite + TSConfig + GitHub Pages workflow
	writeFile(
		path.join(dir, 'package.json'),
		JSON.stringify(
			{
				name: `officify-${app.slug}`,
				version: '1.0.0',
				private: true,
				type: 'module',
				scripts: {
					dev: 'vite',
					build: 'vite build',
					preview: 'vite preview'
				},
				dependencies: {
					'@lucide/svelte': '^1.25.0',
					dexie: '^4.4.3'
				},
				devDependencies: {
					'@sveltejs/vite-plugin-svelte': '^6.2.1',
					'@tailwindcss/forms': '^0.5.10',
					'@tailwindcss/typography': '^0.5.16',
					'@tailwindcss/vite': '^4.1.11',
					svelte: '^5.56.1',
					tailwindcss: '^4.1.11',
					typescript: '^5.9.3',
					vite: '^7.3.6'
				}
			},
			null,
			2
		)
	);

	writeFile(
		path.join(dir, 'vite.config.ts'),
		`import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
	base: './',
	plugins: [
		tailwindcss(),
		svelte(),
		{
			name: 'github-pages-compat',
			closeBundle() {
				const dist = resolve(__dirname, 'dist');
				if (existsSync(resolve(dist, 'index.html'))) {
					copyFileSync(resolve(dist, 'index.html'), resolve(dist, '404.html'));
					writeFileSync(resolve(dist, '.nojekyll'), '');
				}
			}
		}
	],
	build: {
		outDir: 'dist',
		emptyOutDir: true
	}
});
`
	);

	writeFile(
		path.join(dir, 'svelte.config.js'),
		`import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
export default { preprocess: vitePreprocess() };
`
	);

	writeFile(
		path.join(dir, 'index.html'),
		`<!doctype html>
<html lang="pt" class="dark">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>${app.title}</title>
		<link rel="icon" type="image/png" href="./officify/${app.icon || 'slides.png'}" />
	</head>
	<body>
		<div id="app"></div>
		<script type="module" src="/src/main.ts"></script>
	</body>
</html>
`
	);

	writeFile(path.join(dir, '.github/workflows/pages.yml'), PAGES_YML);

	// Copy icons into public/officify/
	const pubIcons = path.join(dir, 'public/officify');
	fs.mkdirSync(pubIcons, { recursive: true });
	for (const img of ['doc.png', 'sheet.png', 'slides.png']) {
		fs.copyFileSync(path.join(SRC_ICONS, img), path.join(pubIcons, img));
	}

	// Copy app.css and main.ts
	const baseCss = fs
		.readFileSync(SRC_CSS, 'utf8')
		.replace("@import 'tw-animate-css';", '');
	writeFile(path.join(src, 'app.css'), baseCss);
	writeFile(
		path.join(src, 'main.ts'),
		`import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';

const app = mount(App, { target: document.getElementById('app')! });
export default app;
`
	);

	// Common lib files
	writeFile(path.join(lib, 'api-origin.ts'), COMMON_API_ORIGIN_TS);
	writeFile(path.join(lib, 'ai.ts'), COMMON_AI_TS);
	writeFile(path.join(lib, 'gguf.ts'), COMMON_GGUF_TS);
	writeFile(path.join(lib, 'db.svelte.ts'), COMMON_DB_TS);
	writeFile(path.join(lib, 'bridge.ts'), COMMON_BRIDGE_TS);
	fs.copyFileSync(path.join(SRC_OFFICIFY, 'prefs.svelte.ts'), path.join(lib, 'prefs.svelte.ts'));

	// Copy only the formats & editor files needed by each standalone app!
	if (app.kind) {
		copyDir(path.join(SRC_OFFICIFY, 'formats'), path.join(lib, 'formats'));
		fs.copyFileSync(path.join(SRC_OFFICIFY, 'AiPanel.svelte'), path.join(lib, 'AiPanel.svelte'));
		if (app.kind === 'doc') {
			fs.copyFileSync(path.join(SRC_OFFICIFY, 'DocEditor.svelte'), path.join(lib, 'DocEditor.svelte'));
		} else if (app.kind === 'sheet') {
			fs.copyFileSync(path.join(SRC_OFFICIFY, 'SheetEditor.svelte'), path.join(lib, 'SheetEditor.svelte'));
			fs.copyFileSync(path.join(SRC_OFFICIFY, 'sheet-eval.ts'), path.join(lib, 'sheet-eval.ts'));
		} else if (app.kind === 'slides') {
			for (const f of ['SlidesEditor.svelte', 'SlideView.svelte', 'ChartSvg.svelte', 'Icon.svelte', 'editor.ts']) {
				fs.copyFileSync(path.join(SRC_OFFICIFY, f), path.join(lib, f));
			}
		}
		// Patch AiPanel link to #/ instead of #/ai
		const aiPanelPath = path.join(lib, 'AiPanel.svelte');
		const aiPanel = fs.readFileSync(aiPanelPath, 'utf8').replace('href="#/ai"', 'href="#/"');
		fs.writeFileSync(aiPanelPath, aiPanel, 'utf8');

		writeFile(path.join(src, 'App.svelte'), EDITOR_APP_SVELTE(app.kind, app.title));
	} else {
		writeFile(path.join(src, 'App.svelte'), WORKSPACE_APP_SVELTE);
	}

	console.log(`Building standalone ${app.slug}...`);
	execSync('npx vite build', { cwd: dir, stdio: 'inherit' });
}

console.log('All standalone Officify editors built successfully!');
