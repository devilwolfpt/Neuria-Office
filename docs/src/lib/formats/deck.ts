import type { DeckModel, DeckSpec, El, SlideModel, SlideSpec } from './model';
import { hex6 } from './xml';

export const SW = 1000, SH = 562.5;
const PALETTE = ['E4572E', '17BEBB', 'FFC914', '76B041', '7B5EA7'];
export const seriesColor = (accent: string, i: number) => (i === 0 ? accent : PALETTE[(i - 1) % PALETTE.length]);
let n = 0;
const id = () => `e${++n}`;
type TEl = Extract<El, { type: 'text' }>;
const T = (x: number, y: number, w: number, h: number, paras: TEl['paras'], anchor: 't' | 'm' | 'b' = 't'): El => ({ id: id(), type: 'text', x, y, w, h, paras, anchor });
const R = (x: number, y: number, w: number, h: number, fill: string, extra: Partial<Extract<El, { type: 'rect' }>> = {}): El => ({ id: id(), type: 'rect', x, y, w, h, fill, ...extra });

export function layoutSlide(s: SlideSpec, accent: string, index: number): SlideModel {
	const layout = s.layout ?? (index === 0 ? 'title' : s.chart ? 'chart' : s.table ? 'table' : s.stats ? 'stats' : s.right ? 'two' : 'bullets');
	const ink = '1B2733';
	const els: El[] = [];
	let bg = 'FFFFFF';
	if (layout === 'title' || layout === 'section') {
		bg = layout === 'title' ? accent : '16202B';
		els.push(R(60, 245, 70, 6, layout === 'title' ? 'FFFFFF' : accent));
		els.push(T(60, 120, 820, 115, [{ text: s.title, size: layout === 'title' ? 46 : 38, bold: true, color: 'FFFFFF' }], 'b'));
		const sub = s.subtitle ?? s.bullets?.join(' · ');
		if (sub) els.push(T(60, 270, 780, 120, [{ text: sub, size: 20, color: layout === 'title' ? 'E8EEF5' : 'B8C4D2' }]));
	} else if (layout === 'quote') {
		bg = 'F4F6F9';
		els.push(R(80, 150, 8, 220, accent));
		els.push(T(112, 140, 790, 240, [{ text: `“${s.bullets?.[0] ?? s.title}”`, size: 34, color: ink }], 'm'));
		if (s.subtitle) els.push(T(112, 400, 700, 40, [{ text: `— ${s.subtitle}`, size: 18, color: '5A6877' }]));
	} else {
		els.push(R(0, 0, 14, SH, accent));
		els.push(T(56, 34, 880, 70, [{ text: s.title, size: 30, bold: true, color: ink }], 'm'));
		els.push(R(60, 108, 56, 4, accent));
		const bx = 60, by = 140, bw = 880, bh = 360;
		const pts = (a: string[] | undefined, size: number) => (a ?? []).map((b) => ({ text: b, size, color: '2C3A47', bullet: true }));
		if (layout === 'bullets') els.push(T(bx, by, bw, bh, pts(s.bullets, (s.bullets?.length ?? 0) > 6 ? 18 : 22)));
		else if (layout === 'two') {
			els.push(T(bx, by, 420, bh, pts(s.bullets, 20)));
			els.push(R(500, by, 1, bh - 20, 'D5DAE0'));
			els.push(T(530, by, 410, bh, pts(s.right, 20)));
		} else if (layout === 'table' && s.table) els.push({ id: id(), type: 'table', x: bx, y: by, w: bw, h: Math.min(bh, 44 * s.table.length), rows: s.table, color: accent });
		else if (layout === 'chart' && s.chart) els.push({ id: id(), type: 'chart', chart: s.chart, color: accent, x: bx, y: by, w: bw, h: bh });
		else if (layout === 'stats') {
			const st = s.stats ?? [];
			const cw = (bw - (st.length - 1) * 24) / Math.max(1, st.length);
			st.forEach((k, i) => {
				const x = bx + i * (cw + 24);
				els.push(R(x, by + 20, cw, 220, 'F4F6F9', { radius: true }));
				els.push(R(x, by + 20, cw, 6, accent));
				els.push(T(x + 16, by + 56, cw - 32, 90, [{ text: k.value, size: 48, bold: true, color: accent }], 'm'));
				els.push(T(x + 16, by + 150, cw - 32, 70, [{ text: k.label, size: 18, color: '4A5866' }]));
			});
		}
		els.push(T(840, 520, 110, 22, [{ text: String(index + 1), size: 11, color: '8A96A3', align: 'r' }]));
	}
	return { bg, els, notes: s.notes };
}

export function buildDeck(spec: DeckSpec): DeckModel {
	n = 0;
	const accent = hex6(spec.accent, '2B5FD9');
	return { title: spec.title, accent, slides: spec.slides.map((s, i) => layoutSlide(s, accent, i)) };
}
