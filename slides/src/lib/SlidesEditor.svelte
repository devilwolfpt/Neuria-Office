<script lang="ts">
	import AiPanel from './AiPanel.svelte';
	import ChartSvg from './ChartSvg.svelte';
	import Icon from './Icon.svelte';
	import SlideView from './SlideView.svelte';
	import { KINDS } from './db.svelte';
	import {
		History, LAYOUTS, SH, SW, TABLES, chartToText, fresh, fromHex, infographic, newChart, newImage, newLine, newShape, newTable, newText,
		outline, parseSpecs, readImage, resizeBox, rotateTo, slideFromLayout, snapMove, specsToSlides, textToChart, toContent, toHex, uid, type Handle
	} from './editor';
	import { mdToDeck } from './formats/parse';
	import { LINES, SHAPES, shapePath } from './formats/shapes';
	import type { ChartData, DeckContent, El, TextPara } from './formats/model';

	interface Props {
		content: unknown;
		title: string;
		saved: boolean;
		ontitle: (t: string) => void;
		onchange: (c: DeckContent) => void;
		onexport: () => void;
	}
	let { content, title, saved, ontitle, onchange, onexport }: Props = $props();

	const ACCENT = KINDS.slides.color;
	let deck = $state<DeckContent>(toContent(content));
	let cur = $state(0);
	let sel = $state<string | null>(null);
	let editing = $state<string | null>(null);
	let guides = $state<{ x: number | null; y: number | null }>({ x: null, y: null });
	let tab = $state<string | null>('shapes');
	let mobileSlidesOpen = $state(false);
	let q = $state('');
	let newLayout = $state('blank');
	let menu = $state(false);
	let notesOpen = $state(false);
	let presenting = $state(false);
	let chartDlg = $state<{ id: string; text: string } | null>(null);
	let aw = $state(900);
	let ah = $state(600);
	let vw = $state(1200);
	let vh = $state(800);
	let stage: HTMLDivElement | undefined = $state();
	let fileInput: HTMLInputElement | undefined = $state();
	let uploadTarget: string | null = null;
	let dragFrom = -1;

	const slide = $derived(deck.slides[cur]);
	const selEl = $derived(slide?.els.find((e) => e.id === sel) ?? null);
	const scale = $derived(Math.max(0.25, Math.min((aw - 64) / SW, (ah - 40) / SH)));

	/* ---------- history ---------- */
	const hist = new History();
	let hv = $state(0);
	const snap = () => JSON.stringify($state.snapshot(deck));
	hist.push(snap());
	const canUndo = $derived(hv >= 0 && hist.canUndo);
	const canRedo = $derived(hv >= 0 && hist.canRedo);
	function commit() {
		hist.push(snap());
		hv++;
		onchange($state.snapshot(deck) as DeckContent);
	}
	let timer: ReturnType<typeof setTimeout>;
	const commitSoon = () => (clearTimeout(timer), (timer = setTimeout(commit, 500)));
	function restore(s: string | null) {
		if (!s) return;
		deck = JSON.parse(s);
		cur = Math.min(cur, deck.slides.length - 1);
		sel = null;
		editing = null;
		hv++;
		onchange($state.snapshot(deck) as DeckContent);
	}
	const undo = () => restore(hist.undo(snap()));
	const redo = () => restore(hist.redo());

	/* ---------- elements ---------- */
	function addEl(el: El | El[]) {
		const list = Array.isArray(el) ? el : [el];
		slide.els.push(...list);
		sel = list[list.length - 1].id;
		editing = null;
		commit();
	}
	function remove() {
		if (!selEl) return;
		slide.els = slide.els.filter((e) => e.id !== sel);
		sel = null;
		editing = null;
		commit();
	}
	function duplicate() {
		if (!selEl) return;
		const c = { ...structuredClone($state.snapshot(selEl)), id: uid(), x: selEl.x + 20, y: selEl.y + 20 } as El;
		slide.els.push(c);
		sel = c.id;
		commit();
	}
	function order(front: boolean) {
		if (!selEl) return;
		const rest = slide.els.filter((e) => e.id !== sel);
		const me = slide.els.find((e) => e.id === sel)!;
		slide.els = front ? [...rest, me] : [me, ...rest];
		commit();
	}
	function eachPara(fn: (p: TextPara) => void) {
		if (selEl?.type === 'text') selEl.paras.forEach(fn);
		commit();
	}
	const p0 = $derived(selEl?.type === 'text' ? selEl.paras[0] : undefined);

	/* ---------- pointer interaction ---------- */
	type Drag = { mode: 'move' | 'resize' | 'rotate'; handle?: Handle; sx: number; sy: number; o: { x: number; y: number; w: number; h: number; rot: number }; moved: boolean };
	let drag: Drag | null = null;
	const pt = (e: { clientX: number; clientY: number }) => {
		const r = stage!.getBoundingClientRect();
		return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
	};
	const boxOf = (el: El) => ({ x: el.x, y: el.y, w: el.w, h: el.h, rot: el.rot ?? 0 });
	function pick(e: PointerEvent, el: El) {
		if (editing === el.id) return;
		if (editing) endEdit();
		sel = el.id;
		const p = pt(e);
		drag = { mode: 'move', sx: p.x, sy: p.y, o: boxOf(el), moved: false };
	}
	function startHandle(e: PointerEvent, handle: Handle | 'rot') {
		if (!selEl) return;
		e.stopPropagation();
		e.preventDefault();
		const p = pt(e);
		drag = { mode: handle === 'rot' ? 'rotate' : 'resize', handle: handle === 'rot' ? undefined : handle, sx: p.x, sy: p.y, o: boxOf(selEl), moved: false };
	}
	function onmove(e: PointerEvent) {
		if (!drag || !selEl) return;
		const p = pt(e), dx = p.x - drag.sx, dy = p.y - drag.sy, o = drag.o;
		if (!drag.moved && Math.hypot(dx, dy) * scale < 3) return;
		drag.moved = true;
		if (drag.mode === 'move') {
			let nx = o.x + dx, ny = o.y + dy;
			if (!e.altKey) {
				const s = snapMove({ x: nx, y: ny, w: o.w, h: o.h }, slide.els.filter((x) => x.id !== selEl.id).map(boxOf), 5);
				nx = s.x; ny = s.y; guides = s.guides;
			}
			selEl.x = nx; selEl.y = ny;
		} else if (drag.mode === 'resize') {
			const ratioDefault = selEl.type === 'img' || selEl.type === 'chart';
			const r = resizeBox(o, drag.handle!, dx, dy, (ratioDefault ? !e.shiftKey : e.shiftKey) && drag.handle!.length === 2);
			selEl.x = r.x; selEl.y = r.y; selEl.w = r.w; selEl.h = r.h;
		} else {
			selEl.rot = rotateTo(o, p.x, p.y, e.shiftKey);
		}
	}
	function onup() {
		if (drag?.moved) commit();
		drag = null;
		guides = { x: null, y: null };
	}
	function stageDown(e: PointerEvent) {
		if ((e.target as HTMLElement).closest('[data-el],[data-ui]')) return;
		if (editing) endEdit();
		sel = null;
	}

	/* ---------- inline editing ---------- */
	function dbl(el: El) {
		if (el.type === 'text' || el.type === 'table') editing = el.id;
		else if (el.type === 'img') (uploadTarget = el.id), fileInput?.click();
		else if (el.type === 'chart') openChartData(el);
	}
	function editText(id: string, value: string) {
		const t = slide.els.find((e) => e.id === id);
		if (t?.type !== 'text') return;
		t.paras = value.split('\n').map((l, i) => ({ ...(t.paras[i] ?? t.paras[t.paras.length - 1] ?? { size: 20 }), text: l }));
	}
	function endEdit() {
		editing = null;
		commit();
	}
	function editCell(id: string, r: number, c: number, v: string) {
		const t = slide.els.find((e) => e.id === id);
		if (t?.type !== 'table') return;
		t.rows[r][c] = v;
		commitSoon();
	}
	function tableOp(op: 'row+' | 'row-' | 'col+' | 'col-') {
		if (selEl?.type !== 'table') return;
		const rows = selEl.rows, cols = rows[0]?.length ?? 1;
		if (op === 'row+') { rows.push(Array(cols).fill('')); selEl.h += 48; }
		if (op === 'row-' && rows.length > 1) { rows.pop(); selEl.h = Math.max(48, selEl.h - 48); }
		if (op === 'col+') rows.forEach((r) => r.push(''));
		if (op === 'col-' && cols > 1) rows.forEach((r) => r.pop());
		commit();
	}
	function openChartData(el: El) {
		if (el.type === 'chart') chartDlg = { id: el.id, text: chartToText($state.snapshot(el.chart) as ChartData) };
	}
	function applyChartData() {
		const c = chartDlg && slide.els.find((e) => e.id === chartDlg!.id);
		if (c?.type === 'chart') c.chart = textToChart(chartDlg!.text, $state.snapshot(c.chart) as ChartData);
		chartDlg = null;
		commit();
	}

	/* ---------- images ---------- */
	async function onFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		try {
			const img = await readImage(f);
			const target = uploadTarget && slide.els.find((x) => x.id === uploadTarget);
			uploadTarget = null;
			if (target?.type === 'img') {
				target.src = img.src;
				commit();
			} else {
				const k = Math.min(1, 640 / img.w, 400 / img.h);
				const el = newImage(img.src);
				if (el.type === 'img') { el.w = img.w * k; el.h = img.h * k; el.x = (SW - el.w) / 2; el.y = (SH - el.h) / 2; }
				addEl(el);
			}
		} catch {
			/* invalid image */
		}
	}

	/* ---------- slides ---------- */
	function addSlide() {
		deck.slides.splice(cur + 1, 0, slideFromLayout(newLayout, deck.accent, deck.slides.length));
		cur++;
		sel = null;
		commit();
	}
	function dupSlide() {
		deck.slides.splice(cur + 1, 0, fresh($state.snapshot(slide) as typeof slide));
		cur++;
		menu = false;
		commit();
	}
	function delSlide() {
		menu = false;
		if (deck.slides.length < 2) return;
		deck.slides.splice(cur, 1);
		cur = Math.min(cur, deck.slides.length - 1);
		sel = null;
		commit();
	}
	function moveSlide(from: number, to: number) {
		if (to < 0 || to >= deck.slides.length || from === to) return;
		const [s] = deck.slides.splice(from, 1);
		deck.slides.splice(to, 0, s);
		cur = to;
		menu = false;
		commit();
	}
	function applyLayout(key: string) {
		const s = slideFromLayout(key, deck.accent, cur === 0 ? 0 : cur);
		slide.els = s.els;
		slide.bg = s.bg;
		sel = null;
		commit();
	}
	function setTheme(next: string) {
		const old = deck.accent;
		const sw = (v?: string) => (v === old ? next : v);
		for (const s of deck.slides) {
			s.bg = sw(s.bg) ?? s.bg;
			for (const e of s.els) {
				if (e.type === 'rect') { e.fill = sw(e.fill) ?? e.fill; e.stroke = sw(e.stroke); }
				else if (e.type === 'text') e.paras.forEach((p) => (p.color = sw(p.color)));
				else e.color = sw(e.color) ?? e.color;
			}
		}
		deck.accent = next;
		commit();
	}

	/* ---------- AI ---------- */
	const JSONFMT =
		'Responde APENAS com JSON válido: {"slides":[{"layout":"title|section|bullets|two|table|chart|quote|stats","title":"...","subtitle":"...","bullets":["..."],"right":["..."],"table":[["cab","cab"],["v","v"]],"chart":{"kind":"bar|hbar|line|pie|donut","title":"...","labels":["..."],"series":[{"name":"...","values":[1,2]}]},"stats":[{"value":"85%","label":"..."}],"notes":"..."}]}. O primeiro diapositivo usa layout "title". Usa gráficos, tabelas e números quando fizerem sentido; 3 a 5 tópicos curtos por diapositivo.';
	function applyAi(text: string) {
		const specs = parseSpecs(text) ?? mdToDeck(text, deck.accent).slides;
		const slides = specsToSlides(specs, deck.accent);
		if (!slides.length) return;
		deck.slides = slides;
		cur = 0;
		sel = null;
		commit();
	}

	/* ---------- keyboard ---------- */
	function onkey(e: KeyboardEvent) {
		if (presenting) {
			if (e.key === 'Escape') presenting = false;
			if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') cur = Math.min(deck.slides.length - 1, cur + 1);
			if (e.key === 'ArrowLeft' || e.key === 'PageUp') cur = Math.max(0, cur - 1);
			return;
		}
		const t = e.target as HTMLElement;
		if (t.closest('input,textarea,select,[contenteditable]')) return;
		const mod = e.ctrlKey || e.metaKey;
		if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
		else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
		else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
		else if ((e.key === 'Delete' || e.key === 'Backspace') && selEl) { e.preventDefault(); remove(); }
		else if (e.key === 'Escape') { sel = null; menu = false; }
		else if (selEl && e.key.startsWith('Arrow')) {
			e.preventDefault();
			const s = e.shiftKey ? 10 : 1;
			selEl.x += e.key === 'ArrowRight' ? s : e.key === 'ArrowLeft' ? -s : 0;
			selEl.y += e.key === 'ArrowDown' ? s : e.key === 'ArrowUp' ? -s : 0;
			commitSoon();
		}
	}

	/* ---------- ui data ---------- */
	const TABS = [
		{ id: 'ai', label: 'IA', d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z' },
		{ id: 'blocks', label: 'Blocos', d: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z' },
		{ id: 'text', label: 'Texto', d: 'M4 7V4h16v3M9 20h6M12 4v16' },
		{ id: 'charts', label: 'Gráficos', d: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
		{ id: 'infographic', label: 'Infografia', d: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
		{ id: 'tables', label: 'Tabelas', d: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16' },
		{ id: 'images', label: 'Imagens', d: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M9 9h.01' },
		{ id: 'shapes', label: 'Formas', d: 'M6 3l4 7H2zM14 14h8v8h-8zM8 14a4 4 0 100 8 4 4 0 000-8' }
	];
	const FONTS = ['Calibri', 'Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New'];
	const CHARTS: { kind: ChartData['kind']; label: string }[] = [
		{ kind: 'bar', label: 'Barras' }, { kind: 'hbar', label: 'Barras horizontais' }, { kind: 'line', label: 'Linhas' }, { kind: 'pie', label: 'Circular' }, { kind: 'donut', label: 'Anel' }
	];
	const INFOS: { k: Parameters<typeof infographic>[0]; label: string }[] = [
		{ k: 'progress', label: 'Barra de progresso' }, { k: 'kpi', label: 'Indicador' }, { k: 'timeline', label: 'Cronologia' }, { k: 'steps', label: 'Passos' }, { k: 'callout', label: 'Citação em destaque' }
	];
	const TABLE_LABELS: Record<string, string> = { simple: 'Tabela simples', compare: 'Comparação', tracker: 'Controlo de projeto', metrics: 'Métricas' };
	const sample = (k: ChartData['kind']) => (newChart(k) as Extract<El, { type: 'chart' }>).chart;
	const FRAMES = ['rect', 'roundRect', 'ellipse', 'pentagon', 'hexagon', 'star5', 'diamond'];
	const btn = 'grid size-8 shrink-0 place-items-center rounded-md text-sm hover:bg-accent';
	const on = 'bg-accent';
	const shapesShown = $derived(SHAPES.filter((s) => s.label.toLowerCase().includes(q.toLowerCase())));
	const hex = (c?: string) => '#' + c;
</script>

<svelte:window onkeydown={onkey} onpointermove={onmove} onpointerup={onup} bind:innerWidth={vw} bind:innerHeight={vh} />

<div class="slides-editor-root flex h-dvh flex-col bg-background text-foreground">
	<!-- top bar -->
	<header class="slides-editor-header flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
		<div class="slides-editor-title flex min-w-0 flex-1 items-center gap-3">
			<a href="#/office/slides" class="flex items-center gap-2 rounded-lg p-1 hover:bg-accent" title="Voltar às apresentações" aria-label="Voltar às apresentações">
				<img src={KINDS.slides.icon} alt="" class="size-8" />
			</a>
			<input class="min-w-0 flex-1 bg-transparent text-base font-medium outline-none" aria-label="Título" value={title} oninput={(e) => ontitle(e.currentTarget.value)} />
			<button
				class="mobile-slides-toggle"
				type="button"
				aria-controls="slide-strip-panel"
				aria-expanded={mobileSlidesOpen}
				onclick={() => (mobileSlidesOpen = !mobileSlidesOpen)}
			>Diapositivos</button>
		</div>
		<div class="slides-editor-actions flex shrink-0 items-center gap-3">
			<span class="text-xs text-muted-foreground">{saved ? 'Guardado' : 'A guardar…'}</span>
			<div class="flex items-center rounded-full border border-border bg-muted/40 px-1">
				<button class={btn} title="Desfazer (Ctrl+Z)" aria-label="Desfazer" disabled={!canUndo} class:opacity-40={!canUndo} onclick={undo}><Icon d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" size={17} /></button>
				<button class={btn} title="Refazer (Ctrl+Y)" aria-label="Refazer" disabled={!canRedo} class:opacity-40={!canRedo} onclick={redo}><Icon d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" size={17} /></button>
				<span class="mx-1 h-5 w-px bg-border"></span>
				<button class={btn} title="Apresentar" aria-label="Apresentar" onclick={() => (presenting = true)}><Icon d="M6 4l14 8-14 8z" size={16} /></button>
			</div>
			<button class="flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium text-black" style="background:{ACCENT}" onclick={onexport}>
				Exportar .pptx <Icon d="M12 3v12M7 10l5 5 5-5M4 21h16" size={16} />
			</button>
		</div>
	</header>

	<div class="slides-editor-content flex min-h-0 flex-1">
		<!-- slide strip -->
		<aside
			id="slide-strip-panel"
			class="slide-strip flex w-[212px] shrink-0 flex-col border-r border-border"
			class:mobile-open={mobileSlidesOpen}
			inert={vw <= 640 && !mobileSlidesOpen}
		>
			<div class="mobile-strip-heading">
				<strong>Diapositivos</strong>
				<button type="button" onclick={() => (mobileSlidesOpen = false)}>Fechar</button>
			</div>
			<div class="min-h-0 flex-1 space-y-3 overflow-auto p-3">
				{#each deck.slides as s, i (i)}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div class="flex gap-2" draggable="true" ondragstart={() => (dragFrom = i)} ondragover={(e) => e.preventDefault()} ondrop={() => moveSlide(dragFrom, i)}>
						<span class="w-3 pt-1 text-[11px] text-muted-foreground">{i + 1}</span>
						<button class="overflow-hidden rounded-md border-2 {i === cur ? '' : 'border-border'}" style={i === cur ? `border-color:${ACCENT}` : ''} aria-label="Diapositivo {i + 1}" onclick={() => ((cur = i), (sel = null), (editing = null), (mobileSlidesOpen = false))}>
							<SlideView slide={s} scale={0.16} />
						</button>
					</div>
				{/each}
			</div>
			<button class="flex flex-col items-center gap-1 border-t border-border py-3 text-xs hover:bg-accent" onclick={addSlide}>
				<Icon d="M12 5v14M5 12h14" size={18} /> Novo diapositivo
			</button>
		</aside>

		<!-- stage -->
		<div class="flex min-w-0 flex-1 flex-col bg-muted/60">
			<div class="flex min-h-0 flex-1 items-center justify-center" bind:clientWidth={aw} bind:clientHeight={ah}>
				{#if slide}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div bind:this={stage} class="relative shadow-xl ring-1 ring-black/10" style="width:{SW * scale}px;height:{SH * scale}px" onpointerdown={stageDown}>
						<SlideView {slide} {scale} editingId={editing} onpick={pick} ondbl={dbl} onedittext={editText} onendedit={endEdit} oncell={editCell} />

						{#if guides.x !== null}<div class="pointer-events-none absolute inset-y-0 w-px bg-fuchsia-500" style="left:{guides.x * scale}px"></div>{/if}
						{#if guides.y !== null}<div class="pointer-events-none absolute inset-x-0 h-px bg-fuchsia-500" style="top:{guides.y * scale}px"></div>{/if}

						{#if selEl && editing !== selEl.id}
							<div class="pointer-events-none absolute" style="left:{selEl.x * scale}px;top:{selEl.y * scale}px;width:{selEl.w * scale}px;height:{selEl.h * scale}px;transform:rotate({selEl.rot ?? 0}deg);outline:1.5px solid {ACCENT}">
								{#each ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as h (h)}
									<!-- svelte-ignore a11y_no_static_element_interactions -->
									<div
										data-ui
										class="pointer-events-auto absolute size-2.5 rounded-sm border bg-white"
										style="border-color:{ACCENT};left:{h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%'};top:{h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%'};transform:translate(-50%,-50%);cursor:{h === 'n' || h === 's' ? 'ns' : h === 'e' || h === 'w' ? 'ew' : h === 'nw' || h === 'se' ? 'nwse' : 'nesw'}-resize"
										onpointerdown={(e) => startHandle(e, h as Handle)}
									></div>
								{/each}
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div data-ui class="pointer-events-auto absolute left-1/2 grid size-5 -translate-x-1/2 cursor-grab place-items-center rounded-full border bg-white" style="top:calc(100% + 14px);border-color:{ACCENT}" title="Rodar (Shift = 15°)" onpointerdown={(e) => startHandle(e, 'rot')}>
									<Icon d="M21 12a9 9 0 11-3-6.7M21 4v5h-5" size={12} />
								</div>
							</div>

							<!-- floating toolbar -->
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<div data-ui class="absolute z-20 flex items-center gap-0.5 rounded-xl border border-border bg-background p-1 shadow-lg" style="left:{Math.max(0, Math.min(selEl.x * scale, SW * scale - 420))}px;top:{selEl.y * scale > 56 ? selEl.y * scale - 52 : (selEl.y + selEl.h) * scale + 36}px" onpointerdown={(e) => e.stopPropagation()}>
								{#if selEl.type === 'text'}
									<select class="h-8 max-w-28 rounded-md bg-transparent px-1 text-sm" aria-label="Tipo de letra" value={p0?.font ?? 'Calibri'} onchange={(e) => eachPara((p) => (p.font = e.currentTarget.value))}>
										{#each FONTS as f (f)}<option>{f}</option>{/each}
									</select>
									<button class={btn} aria-label="Diminuir letra" onclick={() => eachPara((p) => (p.size = Math.max(8, p.size - 2)))}>−</button>
									<span class="w-8 text-center text-sm">{p0?.size}</span>
									<button class={btn} aria-label="Aumentar letra" onclick={() => eachPara((p) => (p.size = Math.min(200, p.size + 2)))}>+</button>
									<input type="color" class="size-7 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Cor do texto" value={toHex(p0?.color ?? '1B2733')} oninput={(e) => selEl.type === 'text' && selEl.paras.forEach((p) => (p.color = fromHex(e.currentTarget.value)))} onchange={commit} />
									<button class="{btn} font-bold {p0?.bold ? on : ''}" aria-label="Negrito" onclick={() => { const v = !p0?.bold; eachPara((p) => (p.bold = v)); }}>B</button>
									<button class="{btn} italic {p0?.italic ? on : ''}" aria-label="Itálico" onclick={() => { const v = !p0?.italic; eachPara((p) => (p.italic = v)); }}>I</button>
									<button class="{btn} underline {p0?.underline ? on : ''}" aria-label="Sublinhado" onclick={() => { const v = !p0?.underline; eachPara((p) => (p.underline = v)); }}>U</button>
									<button class={btn} aria-label="Alinhamento" title="Alinhamento" onclick={() => { const n = ({ l: 'c', c: 'r', r: 'j', j: 'l' } as const)[p0?.align ?? 'l']; eachPara((p) => (p.align = n)); }}>
										<Icon d={p0?.align === 'c' ? 'M4 6h16M7 12h10M5 18h14' : p0?.align === 'r' ? 'M4 6h16M10 12h10M6 18h14' : p0?.align === 'j' ? 'M4 6h16M4 12h16M4 18h16' : 'M4 6h16M4 12h10M4 18h14'} size={16} />
									</button>
									<button class="{btn} {p0?.bullet ? on : ''}" aria-label="Marcadores" onclick={() => { const v = !p0?.bullet; eachPara((p) => (p.bullet = v)); }}><Icon d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" size={16} /></button>
								{:else if selEl.type === 'rect'}
									{#if selEl.geom !== 'line'}
										<label class="flex items-center gap-1 px-1 text-xs text-muted-foreground" title="Preenchimento">Cor <input type="color" class="size-7 cursor-pointer border-0 bg-transparent p-0" value={toHex(selEl.fill || 'FFFFFF')} oninput={(e) => selEl.type === 'rect' && (selEl.fill = fromHex(e.currentTarget.value))} onchange={commit} /></label>
									{/if}

									<label class="flex items-center gap-1 px-1 text-xs text-muted-foreground" title="Contorno">Linha <input type="color" class="size-7 cursor-pointer border-0 bg-transparent p-0" value={toHex(selEl.stroke ?? selEl.fill ?? '000000')} oninput={(e) => selEl.type === 'rect' && (selEl.stroke = fromHex(e.currentTarget.value))} onchange={commit} /></label>
									<input type="number" min="0" max="30" class="h-8 w-14 rounded-md border border-border bg-transparent px-1 text-sm" aria-label="Espessura do contorno" value={selEl.strokeW ?? 2} onchange={(e) => selEl.type === 'rect' && ((selEl.strokeW = Number(e.currentTarget.value)), commit())} />
									{#if selEl.geom !== 'line'}
										<input type="range" min="10" max="100" class="w-20" aria-label="Opacidade" value={Math.round((selEl.opacity ?? 1) * 100)} oninput={(e) => selEl.type === 'rect' && (selEl.opacity = Number(e.currentTarget.value) / 100)} onchange={commit} />
									{:else}
										<button class="{btn} {selEl.dash ? on : ''}" aria-label="Tracejado" onclick={() => selEl.type === 'rect' && ((selEl.dash = !selEl.dash), commit())}>┅</button>
										<button class={btn} aria-label="Seta" onclick={() => selEl.type === 'rect' && ((selEl.arrow = selEl.arrow === 'none' || !selEl.arrow ? 'end' : selEl.arrow === 'end' ? 'both' : 'none'), commit())}>→</button>
									{/if}


								{:else if selEl.type === 'img'}
									<button class="h-8 rounded-md px-2 text-sm hover:bg-accent" onclick={() => ((uploadTarget = selEl!.id), fileInput?.click())}>Substituir</button>
									<select class="h-8 rounded-md bg-transparent px-1 text-sm" aria-label="Forma da moldura" value={selEl.geom ?? 'rect'} onchange={(e) => selEl.type === 'img' && ((selEl.geom = e.currentTarget.value), commit())}>
										{#each FRAMES as f (f)}<option value={f}>{SHAPES.find((s) => s.geom === f)?.label}</option>{/each}
									</select>
								{:else if selEl.type === 'chart'}
									<select class="h-8 rounded-md bg-transparent px-1 text-sm" aria-label="Tipo de gráfico" value={selEl.chart.kind} onchange={(e) => selEl.type === 'chart' && ((selEl.chart.kind = e.currentTarget.value as ChartData['kind']), commit())}>
										{#each CHARTS as c (c.kind)}<option value={c.kind}>{c.label}</option>{/each}
									</select>
									<button class="h-8 rounded-md px-2 text-sm hover:bg-accent" onclick={() => openChartData(selEl!)}>Editar dados</button>
									<input type="color" class="size-7 cursor-pointer border-0 bg-transparent p-0" aria-label="Cor" value={toHex(selEl.color)} oninput={(e) => selEl.type === 'chart' && (selEl.color = fromHex(e.currentTarget.value))} onchange={commit} />
								{:else if selEl.type === 'table'}
									<input type="color" class="size-7 cursor-pointer border-0 bg-transparent p-0" aria-label="Cor do cabeçalho" value={toHex(selEl.color)} oninput={(e) => selEl.type === 'table' && (selEl.color = fromHex(e.currentTarget.value))} onchange={commit} />
									<button class="h-8 rounded-md px-2 text-xs hover:bg-accent" onclick={() => tableOp('row+')}>+ linha</button>
									<button class="h-8 rounded-md px-2 text-xs hover:bg-accent" onclick={() => tableOp('row-')}>− linha</button>
									<button class="h-8 rounded-md px-2 text-xs hover:bg-accent" onclick={() => tableOp('col+')}>+ coluna</button>
									<button class="h-8 rounded-md px-2 text-xs hover:bg-accent" onclick={() => tableOp('col-')}>− coluna</button>
								{/if}
								<span class="mx-0.5 h-5 w-px bg-border"></span>
								<button class={btn} title="Trazer para a frente" aria-label="Trazer para a frente" onclick={() => order(true)}><Icon d="M8 8h12v12H8zM4 16V4h12" size={16} /></button>
								<button class={btn} title="Enviar para trás" aria-label="Enviar para trás" onclick={() => order(false)}><Icon d="M4 4h12v12H4zM20 8v12H8" size={16} /></button>
								<button class={btn} title="Duplicar (Ctrl+D)" aria-label="Duplicar" onclick={duplicate}><Icon d="M9 9h11v11H9zM5 15V4h11" size={16} /></button>
								<button class="{btn} text-destructive" title="Apagar (Del)" aria-label="Apagar" onclick={remove}><Icon d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" size={16} /></button>
							</div>
						{/if}
					</div>
				{/if}
			</div>

			{#if notesOpen && slide}
				<textarea class="mx-auto mb-2 h-20 w-[min(720px,90%)] resize-none rounded-lg border border-border bg-background p-2 text-sm" placeholder="Notas do orador…" aria-label="Notas do orador" bind:value={slide.notes} onchange={commit}></textarea>
			{/if}

			<!-- bottom bar -->
			<div class="relative flex justify-center pb-4">
				<div class="flex items-center gap-1 rounded-xl border border-border bg-background px-3 py-1.5 shadow-md">
					<select class="bg-transparent text-sm outline-none" bind:value={newLayout} aria-label="Esquema do novo diapositivo">
						{#each LAYOUTS as l (l.key)}<option value={l.key}>{l.label}</option>{/each}
					</select>
					<button class={btn} title="Adicionar diapositivo" aria-label="Adicionar diapositivo" onclick={addSlide}><Icon d="M12 5v14M5 12h14" size={16} /></button>
					<span class="mx-1 h-5 w-px bg-border"></span>
					<button class={btn} title="Mais" aria-label="Mais opções" onclick={() => (menu = !menu)}><Icon d="M12 5h.01M12 12h.01M12 19h.01" size={18} /></button>
				</div>
				{#if menu}
					<div class="absolute bottom-14 z-30 w-56 rounded-xl border border-border bg-background p-1 text-sm shadow-xl">
						<button class="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent" onclick={dupSlide}>Duplicar diapositivo</button>
						<button class="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent disabled:opacity-40" disabled={cur === 0} onclick={() => moveSlide(cur, cur - 1)}>Mover para cima</button>
						<button class="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent disabled:opacity-40" disabled={cur === deck.slides.length - 1} onclick={() => moveSlide(cur, cur + 1)}>Mover para baixo</button>
						<button class="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent" onclick={() => ((notesOpen = !notesOpen), (menu = false))}>Notas do orador</button>
						<label class="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-accent">Fundo <input type="color" value={toHex(slide?.bg)} oninput={(e) => slide && (slide.bg = fromHex(e.currentTarget.value))} onchange={commit} /></label>
						<label class="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-accent">Cor do tema <input type="color" value={toHex(deck.accent)} onchange={(e) => setTheme(fromHex(e.currentTarget.value))} /></label>
						<button class="block w-full rounded-lg px-3 py-2 text-left text-destructive hover:bg-accent disabled:opacity-40" disabled={deck.slides.length < 2} onclick={delSlide}>Apagar diapositivo</button>
					</div>
				{/if}
			</div>
		</div>

		<!-- side panel -->
		{#if tab === 'ai'}
			<AiPanel
				accent={ACCENT}
				system="És um assistente que cria apresentações profissionais em português de Portugal. {JSONFMT}"
				actions={[
					{ label: 'Criar a partir de um tema', prompt: `Cria uma apresentação de 7 diapositivos sobre o tema do título do primeiro diapositivo (se for genérico, escolhe um tema útil). ${JSONFMT}` },
					{ label: 'Melhorar texto', prompt: `Melhora o texto de todos os diapositivos mantendo a estrutura. ${JSONFMT}` },
					{ label: 'Acrescentar conclusão', prompt: `Devolve a apresentação completa com um diapositivo final de conclusão. ${JSONFMT}` },
					{ label: 'Acrescentar gráfico', prompt: `Devolve a apresentação completa com mais um diapositivo com um gráfico adequado ao tema. ${JSONFMT}` }
				]}
				context={() => outline(deck.slides)}
				apply={applyAi}
				applyLabel="Aplicar à apresentação"
			/>
		{:else if tab}
			<aside class="tool-panel flex w-80 shrink-0 flex-col overflow-auto border-l border-border p-4">
				<div class="mobile-tool-panel-heading">
					<strong>{TABS.find((item) => item.id === tab)?.label}</strong>
					<button type="button" onclick={() => (tab = null)}>Fechar</button>
				</div>
				{#if tab === 'shapes'}
					<input class="mb-4 border-b border-border bg-transparent pb-2 text-sm outline-none" placeholder="Pesquisar elementos…" bind:value={q} />
					<h3 class="mb-2 text-xs font-medium text-muted-foreground uppercase">Formas básicas</h3>
					<div class="mb-5 grid grid-cols-5 gap-2">
						{#each shapesShown.filter((s) => s.group === 'basic') as s (s.geom)}
							<button class="grid aspect-square place-items-center rounded-lg hover:bg-accent" title={s.label} aria-label={s.label} onclick={() => addEl(newShape(s.geom, deck.accent))}>
								<svg width="34" height="28" viewBox="0 0 34 28"><path d={shapePath(s.geom, 34, 28)} fill={hex(deck.accent)} /></svg>
							</button>
						{/each}
					</div>
					<h3 class="mb-2 text-xs font-medium text-muted-foreground uppercase">Linhas e setas</h3>
					<div class="mb-5 grid grid-cols-4 gap-2">
						{#each LINES as l (l.label)}
							<button class="grid h-10 place-items-center rounded-lg hover:bg-accent" title={l.label} aria-label={l.label} onclick={() => addEl(newLine(l.arrow, l.dash))}>
								<svg width="40" height="12" viewBox="0 0 40 12"><line x1="2" y1="6" x2="34" y2="6" stroke="currentColor" stroke-width="2" stroke-dasharray={l.dash ? '5 3' : undefined} />{#if l.arrow !== 'none'}<path d="M33 1L39 6L33 11Z" fill="currentColor" />{/if}{#if l.arrow === 'both'}<path d="M7 1L1 6L7 11Z" fill="currentColor" />{/if}</svg>
							</button>
						{/each}
					</div>
					<h3 class="mb-2 text-xs font-medium text-muted-foreground uppercase">Setas</h3>
					<div class="grid grid-cols-5 gap-2">
						{#each shapesShown.filter((s) => s.group === 'arrows') as s (s.geom)}
							<button class="grid aspect-square place-items-center rounded-lg hover:bg-accent" title={s.label} aria-label={s.label} onclick={() => addEl(newShape(s.geom, deck.accent))}>
								<svg width="34" height="28" viewBox="0 0 34 28"><path d={shapePath(s.geom, 34, 28)} fill={hex(deck.accent)} /></svg>
							</button>
						{/each}
					</div>
				{:else if tab === 'text'}
					<h3 class="mb-3 text-sm font-medium">Estilos de texto</h3>
					<div class="space-y-2">
						<button class="w-full rounded-xl border border-border px-4 py-3 text-left text-3xl hover:bg-accent" onclick={() => addEl(newText('heading'))}>Título</button>
						<button class="w-full rounded-xl border border-border px-4 py-3 text-left text-xl hover:bg-accent" onclick={() => addEl(newText('sub'))}>Subtítulo</button>
						<button class="w-full rounded-xl border border-border px-4 py-3 text-left hover:bg-accent" onclick={() => addEl(newText('body'))}>Texto</button>
						<button class="w-full rounded-xl border border-border px-4 py-3 text-left hover:bg-accent" onclick={() => addEl(newText('bullet'))}>• Ponto</button>
					</div>
					<p class="mt-4 text-xs text-muted-foreground">Duplo clique numa caixa de texto para a editar.</p>
				{:else if tab === 'charts'}
					<h3 class="mb-3 text-sm font-medium">Gráficos</h3>
					<div class="grid grid-cols-2 gap-3">
						{#each CHARTS as c (c.kind)}
							<button class="rounded-xl border border-border p-2 text-left hover:bg-accent" onclick={() => addEl(newChart(c.kind, deck.accent))}>
								<div class="h-20 overflow-hidden"><div style="width:400px;height:240px;transform:scale(0.33);transform-origin:top left"><ChartSvg chart={{ ...sample(c.kind), title: undefined }} color={deck.accent} w={400} h={240} /></div></div>
								<span class="text-xs">{c.label}</span>
							</button>
						{/each}
					</div>
					<p class="mt-4 text-xs text-muted-foreground">Duplo clique num gráfico para editar os dados.</p>
				{:else if tab === 'infographic'}
					<h3 class="mb-3 text-sm font-medium">Infografias</h3>
					<div class="space-y-2">
						{#each INFOS as i (i.k)}
							<button class="w-full rounded-xl border border-border px-4 py-3 text-left text-sm hover:bg-accent" onclick={() => addEl(infographic(i.k, deck.accent))}>{i.label}</button>
						{/each}
					</div>
				{:else if tab === 'tables'}
					<h3 class="mb-3 text-sm font-medium">Tabelas</h3>
					<div class="grid grid-cols-2 gap-3">
						{#each Object.keys(TABLES) as k (k)}
							<button class="overflow-hidden rounded-xl border border-border text-left hover:bg-accent" onclick={() => addEl(newTable(k, deck.accent))}>
								<div class="space-y-0.5 p-2"><div class="h-2 rounded-sm" style="background:{hex(deck.accent)}"></div>{#each [0, 1, 2] as r (r)}<div class="h-1.5 rounded-sm bg-muted"></div>{/each}</div>
								<span class="block border-t border-border px-2 py-1.5 text-xs">{TABLE_LABELS[k]}</span>
							</button>
						{/each}
					</div>
				{:else if tab === 'images'}
					<h3 class="mb-3 text-sm font-medium">Imagens</h3>
					<button class="mb-4 w-full rounded-xl border border-dashed border-border py-6 text-sm hover:bg-accent" onclick={() => ((uploadTarget = null), fileInput?.click())}>Carregar imagem do computador</button>
					<h3 class="mb-2 text-xs font-medium text-muted-foreground uppercase">Molduras</h3>
					<div class="grid grid-cols-4 gap-2">
						{#each FRAMES as f (f)}
							<button class="grid aspect-square place-items-center rounded-lg bg-muted/50 hover:bg-accent" title={SHAPES.find((s) => s.geom === f)?.label} aria-label={SHAPES.find((s) => s.geom === f)?.label} onclick={() => addEl(newImage('', f))}>
								<svg width="40" height="32" viewBox="0 0 40 32"><path d={shapePath(f, 40, 32)} fill="#b8bec7" /></svg>
							</button>
						{/each}
					</div>
				{:else if tab === 'blocks'}
					<h3 class="mb-3 text-sm font-medium">Esquemas do diapositivo</h3>
					<div class="grid grid-cols-2 gap-3">
						{#each LAYOUTS as l (l.key)}
							<button class="overflow-hidden rounded-xl border border-border text-left hover:bg-accent" onclick={() => applyLayout(l.key)}>
								<SlideView slide={slideFromLayout(l.key, deck.accent, l.key === 'title' ? 0 : 1)} scale={0.14} />
								<span class="block px-2 py-1 text-xs">{l.label}</span>
							</button>
						{/each}
					</div>
					<p class="mt-4 text-xs text-muted-foreground">Substitui o conteúdo do diapositivo atual.</p>
				{/if}
			</aside>
		{/if}

		<!-- rail -->
		<nav class="tool-rail flex w-[76px] shrink-0 flex-col items-center gap-1 overflow-auto border-l border-border py-3" aria-label="Ferramentas">
			{#each TABS as t (t.id)}
				<button class="flex w-16 flex-col items-center gap-1 rounded-xl py-2 text-[11px] {tab === t.id ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60'}" style={tab === t.id ? `color:${ACCENT}` : ''} onclick={() => (tab = tab === t.id ? null : t.id)}>
					<Icon d={t.d} size={20} />{t.label}
				</button>
			{/each}
		</nav>
	</div>
</div>

<input bind:this={fileInput} type="file" accept="image/*" class="hidden" onchange={onFile} />

{#if chartDlg}
	<div class="fixed inset-0 z-[9000] grid place-items-center bg-black/50 p-4" role="dialog" aria-label="Dados do gráfico">
		<div class="w-full max-w-lg rounded-2xl border border-border bg-background p-5 shadow-2xl">
			<h2 class="mb-1 text-lg font-semibold">Dados do gráfico</h2>
			<p class="mb-3 text-sm text-muted-foreground">Primeira linha: nomes das séries. Seguintes: etiqueta e valores, separados por “;”.</p>
			<textarea class="h-48 w-full rounded-lg border border-border bg-muted/30 p-2 font-mono text-sm" bind:value={chartDlg.text}></textarea>
			<div class="mt-3 flex justify-end gap-2">
				<button class="rounded-lg border border-border px-4 py-1.5 text-sm hover:bg-accent" onclick={() => (chartDlg = null)}>Cancelar</button>
				<button class="rounded-lg px-4 py-1.5 text-sm font-medium text-black" style="background:{ACCENT}" onclick={applyChartData}>Aplicar</button>
			</div>
		</div>
	</div>
{/if}

{#if presenting && slide}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="fixed inset-0 z-[10000] grid place-items-center bg-black" onclick={() => (cur = Math.min(deck.slides.length - 1, cur + 1))}>
		<SlideView {slide} scale={Math.min(vw / SW, vh / SH)} />
		<p class="absolute bottom-3 text-xs text-white/50">{cur + 1}/{deck.slides.length} · setas ou clique para navegar · Esc para sair</p>
	</div>
{/if}

<style>
	@media (max-width: 480px) {
		.slides-editor-header {
			height: auto;
			min-height: 3.5rem;
			align-items: stretch;
			flex-direction: column;
			gap: 0.35rem;
			padding: 0.45rem 0.65rem;
		}
		.slides-editor-title { min-height: 2.25rem; gap: 0.5rem; }
		.slides-editor-actions { min-width: 0; flex-wrap: wrap; justify-content: flex-end; gap: 0.35rem; }
		.slides-editor-actions > span { margin-right: auto; white-space: nowrap; }
		.slides-editor-actions > div, .slides-editor-actions > button { flex: none; }
		.slides-editor-actions > button { white-space: nowrap; padding-inline: 0.65rem; }
	}
	.mobile-slides-toggle, .mobile-strip-heading, .mobile-tool-panel-heading { display: none; }
	@media (max-width: 640px) {
		.slides-editor-root { width: 100%; min-width: 0; overflow: hidden; }
		.slides-editor-content { position: relative; min-width: 0; overflow: hidden; }
		.mobile-slides-toggle {
			display: inline-flex;
			flex: none;
			align-items: center;
			border: 1px solid var(--border);
			border-radius: 0.55rem;
			background: var(--background);
			padding: 0.35rem 0.55rem;
			color: var(--foreground);
			font-size: 0.7rem;
			white-space: nowrap;
		}
		.slide-strip {
			position: absolute;
			inset: 0 auto 0 0;
			z-index: 30;
			width: min(212px, calc(100% - 76px));
			max-width: calc(100vw - 76px);
			border-right: 1px solid var(--border);
			background: var(--background);
			box-shadow: 16px 0 36px rgba(0,0,0,.24);
			transform: translateX(-105%);
			visibility: hidden;
			pointer-events: none;
			transition: transform .18s ease, opacity .18s ease;
			opacity: 0;
		}
		.slide-strip.mobile-open {
			transform: translateX(0);
			visibility: visible;
			pointer-events: auto;
			opacity: 1;
		}
		.mobile-strip-heading, .mobile-tool-panel-heading {
			display: flex;
			flex: none;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
			border-bottom: 1px solid var(--border);
			padding: 0.65rem 0.75rem;
			font-size: 0.78rem;
		}
		.mobile-strip-heading button, .mobile-tool-panel-heading button {
			border: 1px solid var(--border);
			border-radius: 0.45rem;
			background: var(--background);
			padding: 0.3rem 0.5rem;
			font-size: 0.68rem;
		}
		.tool-panel {
			position: absolute;
			inset: 0 76px 0 auto;
			z-index: 20;
			width: min(320px, calc(100% - 76px));
			max-width: calc(100vw - 76px);
			border: 1px solid var(--border);
			background: var(--background);
			box-shadow: 0 12px 32px rgba(0,0,0,.22);
			padding: 0;
		}
		.tool-panel > :not(.mobile-tool-panel-heading) {
			margin-left: 1rem;
			margin-right: 1rem;
		}
		.tool-panel > .mobile-tool-panel-heading { margin: 0; }
		.tool-rail { z-index: 10; }
	}
	@media (prefers-reduced-motion: reduce) {
		.slide-strip { transition: none; }
	}
</style>
