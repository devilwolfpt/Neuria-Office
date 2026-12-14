import type { ChartData, DeckContent, El, SlideModel, SlideSpec, TextPara } from './formats/model';
import { buildDeck, layoutSlide, SH, SW } from './formats/deck';
import { hex6 } from './formats/xml';

export { SW, SH };
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export interface Box { x: number; y: number; w: number; h: number; rot?: number }

export const uid = () => Math.random().toString(36).slice(2, 10);
export const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;

/** Resize with a handle, keeping the opposite edge/corner fixed (works with rotation). */
export function resizeBox(o: Required<Box>, handle: Handle, dx: number, dy: number, keepRatio = false, min = 12): Box {
	const a = rad(o.rot), c = Math.cos(a), s = Math.sin(a);
	const lx = dx * c + dy * s, ly = -dx * s + dy * c; // pointer delta in the element's own axes
	const hx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
	const hy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
	let w = hx ? Math.max(min, o.w + hx * lx) : o.w;
	let h = hy ? Math.max(min, o.h + hy * ly) : o.h;
	if (keepRatio && hx && hy) {
		const r = o.w / o.h;
		if (w / o.w > h / o.h) h = w / r; else w = h * r;
		w = Math.max(min, w); h = Math.max(min, h);
	}
	const sx = (hx * (w - o.w)) / 2, sy = (hy * (h - o.h)) / 2; // centre moves by half of the growth
	const cx = o.x + o.w / 2 + sx * c - sy * s, cy = o.y + o.h / 2 + sx * s + sy * c;
	return { x: cx - w / 2, y: cy - h / 2, w, h, rot: o.rot };
}

/** Angle (degrees) for a rotate-handle drag: pointer in slide coordinates */
export function rotateTo(b: Box, px: number, py: number, snap = false) {
	let r = deg(Math.atan2(py - (b.y + b.h / 2), px - (b.x + b.w / 2))) + 90;
	if (snap) r = Math.round(r / 15) * 15;
	return ((Math.round(r * 10) / 10) % 360 + 360) % 360;
}

/** Snap a moving box to slide edges/centre and to other boxes. Returns the new position and guide lines. */
export function snapMove(b: Box, others: Box[], th = 5) {
	const xs = [0, SW / 2, SW], ys = [0, SH / 2, SH];
	for (const o of others) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
	const best = (pts: number[], targets: number[]) => {
		let d = th + 1, shift = 0, at = NaN;
		for (const p of pts) for (const t of targets) if (Math.abs(t - p) < Math.abs(d)) { d = t - p; shift = d; at = t; }
		return Math.abs(d) <= th ? { shift, at } : { shift: 0, at: NaN };
	};
	const bx = best([b.x, b.x + b.w / 2, b.x + b.w], xs), by = best([b.y, b.y + b.h / 2, b.y + b.h], ys);
	return { x: b.x + bx.shift, y: b.y + by.shift, guides: { x: Number.isNaN(bx.at) ? null : bx.at, y: Number.isNaN(by.at) ? null : by.at } };
}

/** Undo / redo using JSON snapshots */
export class History {
	private past: string[] = [];
	private future: string[] = [];
	constructor(private limit = 60) {}
	push(snapshot: string) {
		if (this.past[this.past.length - 1] === snapshot) return;
		this.past.push(snapshot);
		if (this.past.length > this.limit) this.past.shift();
		this.future = [];
	}
	undo(current: string): string | null {
		if (this.past.length < 2) return null;
		this.future.push(this.past.pop()!);
		void current;
		return this.past[this.past.length - 1];
	}
	redo(): string | null {
		const n = this.future.pop();
		if (!n) return null;
		this.past.push(n);
		return n;
	}
	get canUndo() { return this.past.length > 1; }
	get canRedo() { return this.future.length > 0; }
}

/* ---------- element factories ---------- */
export const DEFAULT_ACCENT = '2B5FD9';
const T = (paras: TextPara[], x: number, y: number, w: number, h: number, extra: Partial<Extract<El, { type: 'text' }>> = {}): El => ({ id: uid(), type: 'text', x, y, w, h, paras, ...extra });
export const newText = (kind: 'heading' | 'sub' | 'body' | 'bullet'): El =>
	kind === 'heading' ? T([{ text: 'Adiciona um título', size: 40, bold: true, color: '1B2733' }], 80, 60, 840, 70)
	: kind === 'sub' ? T([{ text: 'Adiciona um subtítulo', size: 26, color: '3A4856' }], 80, 150, 840, 50)
	: kind === 'body' ? T([{ text: 'Adiciona um texto', size: 20, color: '2C3A47' }], 80, 230, 600, 60)
	: T([{ text: 'Adiciona um ponto', size: 20, color: '2C3A47', bullet: true }], 80, 230, 600, 60);
export const newShape = (geom: string, accent = DEFAULT_ACCENT): El => {
	const sq = ['ellipse', 'pentagon', 'hexagon', 'octagon', 'star5', 'plus', 'diamond'].includes(geom);
	return { id: uid(), type: 'rect', x: 380, y: 200, w: sq ? 160 : 240, h: sq ? 160 : 140, fill: accent, geom };
};
export const newLine = (arrow: 'none' | 'end' | 'both', dash = false): El =>
	({ id: uid(), type: 'rect', x: 300, y: 280, w: 400, h: 0, fill: '', geom: 'line', stroke: '1B2733', strokeW: 3, arrow, dash });
export const newImage = (src = '', geom = 'rect'): El => ({ id: uid(), type: 'img', x: 300, y: 140, w: 400, h: 280, src, geom });
export const newChart = (kind: ChartData['kind'], accent = DEFAULT_ACCENT): El => ({
	id: uid(), type: 'chart', x: 120, y: 120, w: 760, h: 360, color: accent,
	chart: { kind, title: 'Título do gráfico', labels: ['Produto', 'Serviços', 'Suporte', 'Formação'], series: [{ name: 'Receita', values: [45, 30, 15, 10] }] }
});
export const TABLES: Record<string, string[][]> = {
	simple: [['Cabeçalho 1', 'Cabeçalho 2', 'Cabeçalho 3'], ['Dado', 'Dado', 'Dado'], ['Dado', 'Dado', 'Dado']],
	compare: [['Funcionalidade', 'Básico', 'Pro'], ['Armazenamento', '10 GB', '100 GB'], ['Colaboração', '3 lugares', 'Ilimitado'], ['Suporte', 'Email', 'Prioritário']],
	tracker: [['Tarefa', 'Responsável', 'Estado', 'Prazo'], ['Desenho', 'Ana', 'Em curso', '15/01'], ['Código', 'Rui', 'Por iniciar', '30/01'], ['Testes', 'Eva', 'Por iniciar', '10/02']],
	metrics: [['Métrica', 'Atual', 'Meta', 'Variação'], ['Receita', '120 k€', '150 k€', '+8%'], ['Clientes', '1 340', '1 500', '+5%'], ['Satisfação', '4,6', '4,8', '+2%']]
};
export const newTable = (key: keyof typeof TABLES, accent = DEFAULT_ACCENT): El => {
	const rows = TABLES[key].map((r) => [...r]);
	return { id: uid(), type: 'table', x: 100, y: 140, w: 800, h: 52 * rows.length, rows, color: accent };
};

/** Small ready-made compositions (several elements) */
export function infographic(kind: 'progress' | 'kpi' | 'timeline' | 'steps' | 'callout', accent = DEFAULT_ACCENT): El[] {
	const R = (x: number, y: number, w: number, h: number, fill: string, extra: Partial<Extract<El, { type: 'rect' }>> = {}): El => ({ id: uid(), type: 'rect', x, y, w, h, fill, ...extra });
	if (kind === 'progress')
		return [T([{ text: 'Progresso', size: 20, bold: true, color: '1B2733' }], 120, 200, 400, 30), R(120, 240, 760, 22, 'E3E7EC', { radius: true }), R(120, 240, 532, 22, accent, { radius: true }), T([{ text: '70%', size: 20, bold: true, color: accent, align: 'r' }], 780, 200, 100, 30)];
	if (kind === 'kpi')
		return [R(330, 160, 340, 220, 'F4F6F9', { radius: true }), R(330, 160, 340, 8, accent), T([{ text: '85%', size: 64, bold: true, color: accent, align: 'c' }], 350, 200, 300, 100, { anchor: 'm' }), T([{ text: 'Descrição do indicador', size: 18, color: '4A5866', align: 'c' }], 350, 310, 300, 50)];
	if (kind === 'timeline') {
		const out: El[] = [R(100, 280, 800, 4, 'C9D1DA')];
		['2023', '2024', '2025', '2026'].forEach((y, i) => {
			const x = 130 + i * 250;
			out.push(R(x, 270, 24, 24, accent, { ellipse: true }), T([{ text: y, size: 20, bold: true, color: '1B2733', align: 'c' }], x - 60, 215, 144, 36), T([{ text: 'Marco importante', size: 14, color: '4A5866', align: 'c' }], x - 60, 310, 144, 60));
		});
		return out;
	}
	if (kind === 'steps')
		return ['Planear', 'Criar', 'Rever', 'Entregar'].map((t, i) =>
			R(80 + i * 210, 230, 230, 100, i % 2 ? '17BEBB' : accent, { geom: 'chevron' })).concat(
			['Planear', 'Criar', 'Rever', 'Entregar'].map((t, i) => T([{ text: t, size: 20, bold: true, color: 'FFFFFF', align: 'c' }], 110 + i * 210, 230, 150, 100, { anchor: 'm' })));
	return [R(120, 180, 8, 180, accent), T([{ text: 'Uma frase memorável ou dado importante para o público.', size: 30, color: '1B2733' }], 150, 170, 700, 200, { anchor: 'm' })];
}

/* ---------- slides ---------- */
export const BLANK = (bg = 'FFFFFF'): SlideModel => ({ bg, els: [] });
export const LAYOUTS: { key: NonNullable<SlideSpec['layout']> | 'blank'; label: string }[] = [
	{ key: 'blank', label: 'Em branco' }, { key: 'title', label: 'Título' }, { key: 'section', label: 'Secção' }, { key: 'bullets', label: 'Tópicos' },
	{ key: 'two', label: 'Duas colunas' }, { key: 'table', label: 'Tabela' }, { key: 'chart', label: 'Gráfico' }, { key: 'quote', label: 'Citação' }, { key: 'stats', label: 'Números' }
];
export function slideFromLayout(key: string, accent: string, index: number): SlideModel {
	if (key === 'blank') return BLANK();
	const spec: SlideSpec = { layout: key as SlideSpec['layout'], title: key === 'title' ? 'Título da apresentação' : 'Título do diapositivo' };
	if (key === 'title') spec.subtitle = 'Subtítulo';
	if (key === 'section') spec.subtitle = 'Descrição da secção';
	if (key === 'bullets') spec.bullets = ['Primeiro ponto', 'Segundo ponto', 'Terceiro ponto'];
	if (key === 'two') { spec.bullets = ['Ponto à esquerda', 'Outro ponto']; spec.right = ['Ponto à direita', 'Outro ponto']; }
	if (key === 'table') spec.table = TABLES.simple;
	if (key === 'chart') spec.chart = { kind: 'bar', title: 'Vendas', labels: ['T1', 'T2', 'T3', 'T4'], series: [{ name: 'Vendas', values: [12, 19, 15, 24] }] };
	if (key === 'quote') { spec.bullets = ['Uma citação que inspire.']; spec.subtitle = 'Autor'; }
	if (key === 'stats') spec.stats = [{ value: '85%', label: 'Satisfação' }, { value: '2,4 M', label: 'Utilizadores' }, { value: '+32%', label: 'Crescimento' }];
	return fresh(layoutSlide(spec, accent, key === 'title' ? 0 : Math.max(1, index)));
}
/** new ids so elements of generated/duplicated slides never collide */
export const fresh = (s: SlideModel): SlideModel => ({ ...structuredClone(s), els: s.els.map((e) => ({ ...structuredClone(e), id: uid() })) });

/** Anything stored before (legacy title/bullets, or v2) -> v2 */
export function toContent(raw: unknown): DeckContent {
	const r = raw as { v?: number; accent?: string; slides?: unknown[] } | undefined;
	if (r?.v === 2 && Array.isArray(r.slides)) return r as DeckContent;
	const legacy = ((r?.slides ?? []) as { title?: string; bullets?: string[] }[]).map((s, i) => ({ layout: i === 0 ? 'title' : 'bullets', title: s.title ?? '', subtitle: i === 0 ? s.bullets?.[0] : undefined, bullets: i === 0 ? undefined : s.bullets?.filter(Boolean) }) as SlideSpec);
	const d = buildDeck({ title: legacy[0]?.title ?? 'Apresentação', accent: DEFAULT_ACCENT, slides: legacy.length ? legacy : [{ layout: 'title', title: 'Título da apresentação', subtitle: 'Subtítulo' }] });
	return { v: 2, accent: d.accent, slides: d.slides.map(fresh) };
}

/** JSON/markdown written by the model -> slides (full layouts) */
export function specsToSlides(specs: SlideSpec[], accent: string): SlideModel[] {
	return buildDeck({ title: '', accent: hex6(accent, DEFAULT_ACCENT), slides: specs }).slides.map(fresh);
}
export function parseSpecs(text: string): SlideSpec[] | null {
	const a = text.indexOf('{'), b = text.lastIndexOf('}');
	if (a < 0 || b < a) return null;
	try {
		const data = JSON.parse(text.slice(a, b + 1));
		const list = (data.slides ?? []) as SlideSpec[];
		return list.length ? list.map((s) => ({ ...s, title: String(s.title ?? ''), bullets: s.bullets?.map(String), right: s.right?.map(String) })) : null;
	} catch { return null; }
}

/** Text of a slide, for the AI context */
export const outline = (slides: SlideModel[]) =>
	slides.map((s, i) => `${i + 1}. ` + s.els.flatMap((e) => (e.type === 'text' ? e.paras.map((p) => p.text) : e.type === 'table' ? [e.rows.map((r) => r.join(' | ')).join(' / ')] : [])).filter(Boolean).join('; ')).join('\n');

/* ---------- chart data <-> text (Etiqueta;Série1;Série2 / linhas) ---------- */
export function chartToText(c: ChartData) {
	return [['', ...c.series.map((s) => s.name)].join(';'), ...c.labels.map((l, i) => [l, ...c.series.map((s) => String(s.values[i] ?? 0))].join(';'))].join('\n');
}
export function textToChart(text: string, base: ChartData): ChartData {
	const rows = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split(/[;\t]/).map((x) => x.trim()));
	if (rows.length < 2 || rows[0].length < 2) return base;
	const num = (s: string) => { const v = Number(String(s).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) ? v : 0; };
	return { ...base, labels: rows.slice(1).map((r) => r[0] ?? ''), series: rows[0].slice(1).map((name, i) => ({ name: name || `Série ${i + 1}`, values: rows.slice(1).map((r) => num(r[i + 1] ?? '')) })) };
}
export const toHex = (c?: string) => '#' + hex6(c, '000000').toLowerCase();
export const fromHex = (c: string) => c.replace('#', '').toUpperCase();

/** Reads an image file, shrinks it (max 1600px) and returns a png/jpeg data URI + size */
export async function readImage(file: File): Promise<{ src: string; w: number; h: number }> {
	const url = URL.createObjectURL(file);
	try {
		const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Imagem inválida')); i.src = url; });
		const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
		const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
		const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
		cv.getContext('2d')!.drawImage(img, 0, 0, w, h);
		return { src: file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif' ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.88), w, h };
	} finally { URL.revokeObjectURL(url); }
}
