import type { ChartData } from './model';
import { seriesColor } from './deck';

/** Chart drawn as simple primitives (local coordinates). The editor renders them as SVG and the
 *  .pptx exporter turns them into native shapes, so both look the same. */
export type Prim =
	| { k: 'rect'; x: number; y: number; w: number; h: number; fill: string; radius?: boolean }
	| { k: 'ellipse'; x: number; y: number; w: number; h: number; fill: string }
	| { k: 'pie'; cx: number; cy: number; r: number; a0: number; a1: number; fill: string }
	| { k: 'seg'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
	| { k: 'text'; x: number; y: number; w: number; h: number; text: string; size: number; color: string; bold?: boolean; align: 'l' | 'c' | 'r' };

const niceMax = (v: number) => {
	const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-9))));
	const f = v / p;
	return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));

export function chartPrims(c: ChartData, accent: string, w: number, h: number): Prim[] {
	const out: Prim[] = [];
	const col = (i: number) => seriesColor(accent, i);
	const titleH = c.title ? 34 : 0;
	if (c.title) out.push({ k: 'text', x: 0, y: 0, w, h: 30, text: c.title, size: 16, bold: true, color: '333333', align: 'l' });

	if (c.kind === 'pie' || c.kind === 'donut') {
		const vals = (c.series[0]?.values ?? []).map((v) => Math.max(0, v));
		const sum = vals.reduce((a, b) => a + b, 0) || 1;
		const ph = h - titleH;
		const r = Math.max(10, Math.min(ph, w * 0.55) / 2 - 4);
		const cx = r + 8, cy = titleH + ph / 2;
		let a = 270;
		vals.forEach((v, i) => {
			const sweep = (v / sum) * 360;
			if (sweep > 0.05) out.push({ k: 'pie', cx, cy, r, a0: a, a1: a + Math.min(sweep, 359.99), fill: col(i) });
			a += sweep;
		});
		if (c.kind === 'donut') out.push({ k: 'ellipse', x: cx - r * 0.55, y: cy - r * 0.55, w: r * 1.1, h: r * 1.1, fill: 'FFFFFF' });
		const lx = cx * 2 + 28;
		vals.forEach((v, i) => {
			const ly = cy - (vals.length * 28) / 2 + i * 28;
			out.push({ k: 'rect', x: lx, y: ly + 4, w: 14, h: 14, fill: col(i), radius: true });
			out.push({ k: 'text', x: lx + 24, y: ly, w: Math.max(40, w - lx - 24), h: 22, text: `${c.labels[i] ?? ''}  ${Math.round((v / sum) * 100)}%`, size: 13, color: '333333', align: 'l' });
		});
		return out;
	}

	const multi = c.series.length > 1;
	const nCat = Math.max(1, c.labels.length), nSer = Math.max(1, c.series.length);
	const max = niceMax(Math.max(1, ...c.series.flatMap((s) => s.values)));
	if (multi)
		c.series.forEach((s, i) => {
			const lx = i * 130;
			out.push({ k: 'rect', x: lx, y: titleH + 4, w: 12, h: 12, fill: col(i), radius: true });
			out.push({ k: 'text', x: lx + 18, y: titleH, w: 108, h: 20, text: s.name, size: 11, color: '444444', align: 'l' });
		});
	const top = titleH + (multi ? 26 : 6);

	if (c.kind === 'hbar') {
		const L = 90, B = 22, pw = w - L - 10, ph = h - top - B, slot = ph / nCat;
		for (let g = 0; g <= 4; g++) {
			const gx = L + (pw * g) / 4;
			out.push({ k: 'rect', x: gx, y: top, w: 0.8, h: ph, fill: 'D5DAE0' });
			out.push({ k: 'text', x: gx - 24, y: top + ph + 3, w: 48, h: 16, text: fmt((max * g) / 4), size: 10, color: '777777', align: 'c' });
		}
		c.labels.forEach((lab, ci) => {
			out.push({ k: 'text', x: 0, y: top + ci * slot, w: L - 8, h: slot, text: lab, size: 11, color: '555555', align: 'r' });
			const bh = Math.min(34, (slot * 0.7) / nSer);
			c.series.forEach((s, si) => {
				const v = Math.max(0, s.values[ci] ?? 0);
				out.push({ k: 'rect', x: L, y: top + ci * slot + (slot - bh * nSer) / 2 + si * bh, w: Math.max(2, (pw * v) / max), h: bh - 3, fill: col(si), radius: true });
			});
		});
		return out;
	}

	const L = 44, B = 26, pw = w - L - 8, ph = h - top - B, slot = pw / nCat;
	for (let g = 0; g <= 4; g++) {
		const gy = top + ph - (ph * g) / 4;
		out.push({ k: 'rect', x: L, y: gy, w: pw, h: 0.8, fill: 'D5DAE0' });
		out.push({ k: 'text', x: 0, y: gy - 9, w: L - 6, h: 18, text: fmt((max * g) / 4), size: 10, color: '777777', align: 'r' });
	}
	c.labels.forEach((lab, ci) => {
		out.push({ k: 'text', x: L + ci * slot, y: top + ph + 4, w: slot, h: 20, text: lab, size: 11, color: '555555', align: 'c' });
	});
	if (c.kind === 'bar') {
		const bw = Math.min(60, (slot * 0.7) / nSer);
		c.labels.forEach((_, ci) =>
			c.series.forEach((s, si) => {
				const v = Math.max(0, s.values[ci] ?? 0), bh = (ph * v) / max;
				out.push({ k: 'rect', x: L + ci * slot + (slot - bw * nSer) / 2 + si * bw, y: top + ph - bh, w: Math.max(2, bw - 3), h: bh, fill: col(si), radius: true });
			})
		);
		return out;
	}
	// line
	c.series.forEach((s, si) => {
		const pts = c.labels.map((_, ci) => ({ x: L + slot * (ci + 0.5), y: top + ph - (ph * Math.max(0, s.values[ci] ?? 0)) / max }));
		pts.slice(1).forEach((p, i) => out.push({ k: 'seg', x1: pts[i].x, y1: pts[i].y, x2: p.x, y2: p.y, color: col(si), width: 3 }));
		pts.forEach((p) => out.push({ k: 'ellipse', x: p.x - 5, y: p.y - 5, w: 10, h: 10, fill: col(si) }));
	});
	return out;
}
