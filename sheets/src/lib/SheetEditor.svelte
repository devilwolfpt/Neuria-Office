<script lang="ts">
	import AiPanel from './AiPanel.svelte';
	import { KINDS, type SheetContent } from './db.svelte';
	import { colName, evalCell, keyOf } from './sheet-eval';

	let { content, onchange }: { content: SheetContent; onchange: (c: SheetContent) => void } =
		$props();
	const ROWS = 50,
		COLS = 14;
	let cells = $state<Record<string, string>>({ ...content.cells });
	let sel = $state({ r: 0, c: 0 });
	let editing = $state('');
	const selKey = $derived(keyOf(sel.r, sel.c));

	const shown = (k: string) => {
		const v = evalCell(k, cells);
		return v === '' ? '' : String(v);
	};
	function set(k: string, v: string) {
		if (v === '') delete cells[k];
		else cells[k] = v;
		onchange({ cells: { ...cells } });
	}
	function csv() {
		const used = Object.keys(cells).map((k) => k.match(/^([A-Z]+)(\d+)$/)!);
		const maxC = Math.max(0, ...used.map((m) => [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0)));
		const maxR = Math.max(0, ...used.map((m) => Number(m[2])));
		const rows: string[] = [];
		for (let r = 0; r < maxR; r++) {
			const row: string[] = [];
			for (let c = 0; c < maxC; c++) row.push(shown(keyOf(r, c)).replace(/;/g, ','));
			rows.push(row.join(';'));
		}
		return rows.join('\n');
	}
	function apply(text: string) {
		const lines = text
			.replace(/```[a-z]*\n?/g, '')
			.split('\n')
			.map((l) => l.trim())
			.filter((l) => l && !/^\|?[\s:|-]+\|?$/.test(l));
		lines.forEach((line, i) => {
			const parts = line.includes('\t')
				? line.split('\t')
				: line.includes('|')
					? line.replace(/^\||\|$/g, '').split('|')
					: line.includes(';')
						? line.split(';')
						: line.split(',');
			parts.forEach((p, j) => {
				if (sel.r + i < ROWS && sel.c + j < COLS) {
					const v = p.trim();
					if (v) cells[keyOf(sel.r + i, sel.c + j)] = v;
				}
			});
		});
		onchange({ cells: { ...cells } });
	}
	function nav(e: KeyboardEvent) {
		const d: Record<string, [number, number]> = {
			ArrowUp: [-1, 0],
			ArrowDown: [1, 0],
			Enter: [1, 0],
			ArrowLeft: [0, -1],
			ArrowRight: [0, 1]
		};
		const m = d[e.key];
		if (!m || (e.key.startsWith('ArrowL') || e.key.startsWith('ArrowR')) && !e.altKey) return;
		e.preventDefault();
		go(sel.r + m[0], sel.c + m[1]);
	}
	function go(r: number, c: number) {
		sel = { r: Math.min(ROWS - 1, Math.max(0, r)), c: Math.min(COLS - 1, Math.max(0, c)) };
		queueMicrotask(() => document.getElementById(`cell-${keyOf(sel.r, sel.c)}`)?.focus());
	}
</script>

<div class="flex min-h-0 flex-1">
	<div class="flex min-w-0 flex-1 flex-col">
		<div class="flex items-center gap-2 border-b border-border px-3 py-2 text-sm">
			<span class="w-12 rounded bg-muted px-2 py-1 text-center font-medium">{selKey}</span>
			<input
				class="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1"
				aria-label="Fórmula"
				placeholder="Valor ou fórmula, p. ex. =SUM(A1:A5)"
				value={cells[selKey] ?? ''}
				oninput={(e) => set(selKey, e.currentTarget.value)}
			/>
		</div>
		<div class="flex-1 overflow-auto">
			<table class="border-separate border-spacing-0 text-sm">
				<thead>
					<tr>
						<th class="sticky top-0 left-0 z-20 h-7 w-10 bg-muted"></th>
						{#each { length: COLS } as _, c (c)}
							<th class="sticky top-0 z-10 h-7 min-w-28 border-b border-l border-border bg-muted font-medium"
								>{colName(c)}</th
							>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each { length: ROWS } as _, r (r)}
						<tr>
							<th class="sticky left-0 z-10 border-b border-border bg-muted px-2 text-xs font-medium"
								>{r + 1}</th
							>
							{#each { length: COLS } as _, c (c)}
								{@const k = keyOf(r, c)}
								<td
									class="border-b border-l border-border p-0"
									style={sel.r === r && sel.c === c ? `outline:2px solid ${KINDS.sheet.color};outline-offset:-2px` : ''}
								>
									<input
										id="cell-{k}"
										class="h-7 w-full bg-transparent px-1.5 outline-none {typeof evalCell(k, cells) === 'number' ? 'text-right' : ''}"
										value={editing === k ? (cells[k] ?? '') : shown(k)}
										onfocus={() => ((sel = { r, c }), (editing = k))}
										onblur={() => (editing = '')}
										oninput={(e) => set(k, e.currentTarget.value)}
										onkeydown={nav}
									/>
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
	<AiPanel
		accent={KINDS.sheet.color}
		system="És um assistente de folhas de cálculo. Quando te pedirem dados, responde APENAS com linhas separadas por ponto e vírgula (CSV), a primeira linha com os cabeçalhos, sem explicações nem markdown. Podes usar fórmulas como =SUM(B2:B6), =AVG(), =MIN(), =MAX(), =COUNT() e operações + - * /."
		actions={[
			{ label: 'Gerar tabela de exemplo', prompt: 'Gera uma tabela de exemplo com 6 linhas de dados e uma linha final de totais com fórmulas.' },
			{ label: 'Adicionar totais', prompt: 'Sugere uma linha de totais com fórmulas para estes dados. Responde só com a linha em CSV.' },
			{ label: 'Explicar dados', prompt: 'Explica em poucas frases o que estes dados mostram.' }
		]}
		context={csv}
		{apply}
		applyLabel="Colar a partir de {selKey}"
	/>
</div>
