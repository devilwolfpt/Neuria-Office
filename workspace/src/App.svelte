<script lang="ts">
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
			base = localStorage.getItem(`neuria-editor-url-${slug}`) || '';
		} catch {}
		if (!base) {
			base = window.location.pathname.includes('/editors/')
				? `${window.location.origin}/editors/${slug}/`
				: `../${slug}/`;
		}
		return id ? `${base}#/${id}` : base;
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
