<script lang="ts">
	import AiPanel from './AiPanel.svelte';
	import { mdToHtml } from './ai';
	import { KINDS } from './db.svelte';
	import { onMount } from 'svelte';

	let { content, onchange }: { content: string; onchange: (c: string) => void } = $props();
	let editor: HTMLDivElement;
	let range: Range | null = null;

	onMount(() => {
		editor.innerHTML = content;
		const track = () => {
			const s = getSelection();
			if (s?.rangeCount && editor.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange();
		};
		document.addEventListener('selectionchange', track);
		return () => document.removeEventListener('selectionchange', track);
	});

	const cmd = (c: string, v?: string) => {
		editor.focus();
		document.execCommand(c, false, v);
		onchange(editor.innerHTML);
	};
	const tools: [string, string, string?][] = [
		['B', 'bold'],
		['I', 'italic'],
		['S', 'underline'],
		['H1', 'formatBlock', 'h1'],
		['H2', 'formatBlock', 'h2'],
		['¶', 'formatBlock', 'p'],
		['• Lista', 'insertUnorderedList'],
		['1. Lista', 'insertOrderedList'],
		['↶', 'undo'],
		['↷', 'redo']
	];

	const selectedText = () => range?.toString().trim() ?? '';
	const context = () => selectedText() || editor.innerText;

	function apply(text: string) {
		editor.focus();
		const s = getSelection();
		if (range) (s?.removeAllRanges(), s?.addRange(range));
		else {
			const r = document.createRange();
			r.selectNodeContents(editor);
			r.collapse(false);
			s?.removeAllRanges();
			s?.addRange(r);
		}
		document.execCommand('insertHTML', false, mdToHtml(text));
		onchange(editor.innerHTML);
	}
	const act = (what: string) =>
		`${what} Responde apenas com o texto final, em português de Portugal.`;
</script>

<div class="flex min-h-0 flex-1">
	<div class="flex min-w-0 flex-1 flex-col">
		<div class="flex flex-wrap gap-1 border-b border-border px-3 py-2">
			{#each tools as [label, c, v] (label)}
				<button
					class="min-w-8 rounded-md px-2 py-1 text-sm hover:bg-accent"
					onmousedown={(e) => e.preventDefault()}
					onclick={() => cmd(c, v)}>{label}</button
				>
			{/each}
		</div>
		<div class="flex-1 overflow-auto bg-muted/20 p-4">
			<div
				bind:this={editor}
				contenteditable="true"
				role="textbox"
				tabindex="0"
				aria-multiline="true"
				aria-label="Corpo do documento"
				oninput={() => onchange(editor.innerHTML)}
				class="doc mx-auto min-h-full max-w-3xl rounded-lg bg-white p-12 text-[15px] leading-relaxed text-neutral-900 shadow-lg outline-none"
				style="--accent:{KINDS.doc.color}"
			></div>
		</div>
	</div>
	<AiPanel
		accent={KINDS.doc.color}
		system="És um assistente de escrita dentro de um editor de documentos. Escreves em português de Portugal, de forma clara, e podes usar markdown simples (#, -, **negrito**)."
		actions={[
			{ label: 'Resumir', prompt: act('Resume o conteúdo atual.') },
			{ label: 'Melhorar', prompt: act('Reescreve o conteúdo atual com melhor clareza e estilo.') },
			{ label: 'Corrigir', prompt: act('Corrige a ortografia e a gramática do conteúdo atual.') },
			{ label: 'Continuar', prompt: act('Continua a escrever a partir do conteúdo atual.') }
		]}
		{context}
		{apply}
		applyLabel="Inserir no documento"
	/>
</div>

<style>
	.doc :global(h1) { font-size: 2rem; font-weight: 700; margin: 0 0 0.6em; }
	.doc :global(h2) { font-size: 1.5rem; font-weight: 600; margin: 1em 0 0.4em; }
	.doc :global(h3) { font-size: 1.2rem; font-weight: 600; margin: 1em 0 0.4em; }
	.doc :global(p) { margin: 0 0 0.8em; }
	.doc :global(ul) { list-style: disc; padding-left: 1.5em; margin: 0 0 0.8em; }
	.doc :global(ol) { list-style: decimal; padding-left: 1.5em; margin: 0 0 0.8em; }
</style>
