<script lang="ts">
	import { listModels, stripThinking, streamChat } from './ai';
	import { FolderOpen } from '@lucide/svelte';
	import { ggufAdd, ggufBrowse, ggufInstall, ggufStatus } from './gguf';
	import { prefs, systemExtras } from './prefs.svelte';
	import { onMount } from 'svelte';

	interface Props {
		system: string;
		actions: { label: string; prompt: string }[];
		context: () => string;
		apply: (text: string) => void;
		applyLabel?: string;
		accent: string;
	}
	let { system, actions, context, apply, applyLabel = 'Inserir', accent }: Props = $props();

	let models = $state<string[]>([]);
	let model = $state('');
	let prompt = $state('');
	let output = $state('');
	let busy = $state(false);
	let error = $state('');
	let ctrl: AbortController | undefined;
	let engineError = $state('');
	let askPath = $state(false);
	let manualPath = $state('');

	let installing = $state(false);
	async function install() {
		installing = true;
		error = '';
		try {
			await ggufInstall();
			await checkEngine();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			installing = false;
		}
	}

	async function checkEngine() {
		try {
			const st = await ggufStatus();
			engineError = st.engine ? '' : st.error;
		} catch {
			engineError = '';
		}
	}

	onMount(async () => {
		checkEngine();
		try {
			models = await listModels();
			const s = prefs.ai.model;
			model = models.includes(s) ? s : (models[0] ?? '');
			if (!models.length) error = 'Ainda não tens modelos. Carrega no ícone de pasta e escolhe um ficheiro .gguf do teu computador.';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	});

	async function pick(action: () => Promise<{ id: string }>) {
		error = '';
		try {
			const { id } = await action();
			if (!id) return;
			askPath = false;
			manualPath = '';
			models = await listModels();
			model = id;
			prefs.ai.model = id;
			checkEngine();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			askPath = true; // se a janela do sistema falhar, deixa colar o caminho
		}
	}
	const addGguf = () => pick(ggufBrowse);

	async function run(p: string) {
		if (!p.trim() || !model || busy) return;
		error = '';
		output = '';
		busy = true;
		ctrl = new AbortController();
		const ctx = context();
		try {
			const user = (ctx ? `Conteúdo atual:\n"""\n${ctx.slice(0, 12000)}\n"""\n\n` : '') + p;
			for await (const piece of streamChat(
				model,
				[
					{ role: 'system', content: [system, systemExtras()].filter(Boolean).join('\n') },
					{ role: 'user', content: user }
				],
				ctrl.signal,
				prefs.ai.temperature
			)) {
				output += piece;
			}
		} catch (e) {
			if ((e as Error).name !== 'AbortError') error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
	const clean = $derived(stripThinking(output));
</script>

<aside class="flex h-full w-80 shrink-0 flex-col gap-3 border-l border-border bg-muted/30 p-3">
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-sm font-semibold">Assistente local <a href="#/" class="ml-1 text-xs font-normal text-muted-foreground underline" title="Preferências do assistente nos ficheiros">preferências</a></h2>
		<select
			class="max-w-40 truncate rounded-md border border-border bg-background px-2 py-1 text-xs"
			bind:value={model}
			onchange={() => (prefs.ai.model = model)}
			aria-label="Modelo"
		>
			{#each models as m (m)}<option value={m}>{m}</option>{/each}
		</select>
		<button class="shrink-0 rounded-md border border-border p-1.5 hover:bg-accent" title="Carregar modelo (.gguf) do computador" aria-label="Carregar modelo .gguf" onclick={addGguf}><FolderOpen class="size-4" /></button>
	</div>

	{#if askPath}
		<form class="flex gap-2" onsubmit={(e) => (e.preventDefault(), manualPath.trim() && pick(() => ggufAdd(manualPath.trim())))}>
			<input class="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs" placeholder="Cola o caminho do .gguf, ex.: C:\\Modelos\\modelo.gguf" bind:value={manualPath} />
			<button class="rounded-md border border-border px-2 text-xs hover:bg-accent">Adicionar</button>
		</form>
	{/if}

	{#if engineError}
		<p class="rounded-md border border-border bg-background p-2 text-xs">
			{engineError}
			<button class="mt-2 rounded-md border border-border px-2 py-1 hover:bg-accent disabled:opacity-50" disabled={installing} onclick={install}>{installing ? 'A instalar… (pode demorar alguns minutos)' : 'Instalar motor agora'}</button>
		</p>
	{/if}

	<div class="flex flex-wrap gap-1.5">
		{#each actions as a (a.label)}
			<button
				class="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-50"
				disabled={busy || !model}
				onclick={() => run(a.prompt)}>{a.label}</button
			>
		{/each}
	</div>

	<form
		class="flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			run(prompt);
		}}
	>
		<input
			class="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm"
			placeholder="Pede algo ao assistente…"
			bind:value={prompt}
		/>
		{#if busy}
			<button type="button" class="rounded-md border border-border px-3 text-sm" onclick={() => ctrl?.abort()}
				>Parar</button
			>
		{:else}
			<button
				class="rounded-md px-3 text-sm font-medium text-black disabled:opacity-50"
				style="background:{accent}"
				disabled={!model || !prompt.trim()}>Enviar</button
			>
		{/if}
	</form>

	{#if error}<p class="text-xs text-destructive">{error}</p>{/if}

	<div class="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-background p-2 text-sm whitespace-pre-wrap">
		{#if clean}{clean}{:else if busy}A pensar… (a primeira resposta carrega o modelo){:else}<span class="text-muted-foreground"
				>A resposta aparece aqui. Corre 100% no teu computador, sem internet.</span
			>{/if}
	</div>

	<button
		class="rounded-md border border-border py-1.5 text-sm hover:bg-accent disabled:opacity-50"
		disabled={!clean || busy}
		onclick={() => apply(clean)}>{applyLabel}</button
	>
</aside>
