<script lang="ts">
	import { onMount } from 'svelte';
	import { ArrowLeft, MessageSquare, Moon, Plus, Sun, Trash2 } from '@lucide/svelte';
	import { getChatUrl } from './lib/api-origin';
	import { installEditorBridge, parseHashRoute } from './lib/bridge';
	import { KINDS, formatDate, officeFiles, type OfficeFile, type OfficeKind } from './lib/db.svelte';
	import { downloadFile, fromStored } from './lib/formats';

	import SheetEditor from './lib/SheetEditor.svelte';

	const KIND: OfficeKind = 'sheet';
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
			window.location.hash = `#/${imported.id}`;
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
		window.location.hash = `#/${created.id}`;
		activeId = created.id;
	}

	const files = $derived(officeFiles.list.filter((f) => f.kind === KIND));
</script>

<svelte:head><title>{activeId && title ? `${title} · ${appTitle}` : 'Officify Sheets'}</title></svelte:head>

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
			<div class="flex h-dvh flex-col bg-background text-foreground">
				<header class="editor-shell-header flex items-center gap-3 border-b border-border bg-card/60 px-4 py-2 backdrop-blur-md">
					<div class="editor-title-group flex min-w-0 flex-1 items-center gap-3">
						<a href="#/" aria-label="Voltar" class="rounded-lg p-1.5 hover:bg-accent"><ArrowLeft class="size-4" /></a>
						<img src={meta.icon} alt="" class="size-7 object-contain" />
						<input class="min-w-0 flex-1 bg-transparent text-base font-medium outline-none" aria-label="Título" value={title} oninput={(e) => setTitle(e.currentTarget.value)} />
					</div>
					<div class="editor-header-actions flex shrink-0 items-center gap-3">
						<span class="text-xs text-muted-foreground">{saved ? 'Guardado' : 'A guardar…'}</span>
						<button class="rounded-lg border border-border px-3 py-1 text-sm hover:bg-accent" onclick={exportFile}>Exportar .{meta.ext}</button>
						<a href={getChatUrl()} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1 text-sm hover:bg-accent">
							<MessageSquare class="size-3.5" /> Chat IA
						</a>
						<button class="rounded-lg p-1.5 hover:bg-accent" aria-label="Alternar tema" onclick={() => applyTheme(!dark)}>
							{#if dark}<Sun class="size-4" />{:else}<Moon class="size-4" />{/if}
						</button>
					</div>
				</header>
				<SheetEditor content={file.content as never} onchange={setContent} />
			</div>
		{/key}
	{/if}

{:else}
	<div class="min-h-dvh bg-background text-foreground">
		<header class="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
			<div class="flex items-center gap-3">
				<img src={meta.icon} alt="" class="size-9 object-contain" />
				<div>
					<h1 class="text-xl font-semibold tracking-tight">Officify Sheets</h1>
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
								onclick={() => confirm(`Apagar "${f.title}"?`) && officeFiles.remove(f.id)}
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

<style>
	@media (max-width: 480px) {
		.editor-shell-header {
			align-items: stretch;
			flex-direction: column;
			gap: 0.35rem;
			padding: 0.45rem 0.65rem;
		}
		.editor-title-group { min-height: 2.25rem; gap: 0.5rem; }
		.editor-header-actions { min-width: 0; flex-wrap: wrap; justify-content: flex-end; gap: 0.35rem; }
		.editor-header-actions > span { margin-right: auto; white-space: nowrap; }
		.editor-header-actions > a, .editor-header-actions > button { flex: none; white-space: nowrap; }
		.editor-header-actions > a { padding-inline: 0.55rem; }
		.editor-header-actions > button:not([aria-label]) { padding-inline: 0.55rem; }
	}
</style>
